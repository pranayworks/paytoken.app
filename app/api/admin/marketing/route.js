import { NextResponse } from "next/server";
import { limit } from "@/lib/rateLimit";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { isPlatformAdmin } from "@/lib/admin";
import { logActivity } from "@/lib/activity";
import { cleanText } from "@/lib/secure";
import { isUuid } from "@/lib/format";
import { indiaToday } from "@/lib/dates";
import { CHANNELS, keys } from "@/lib/salesConfig";

export const dynamic = "force-dynamic";
const fail = (message, status = 400) => NextResponse.json({ error: message }, { status });
const isDate = (d) => typeof d === "string" && /^\d{4}-\d{2}-\d{2}$/.test(d) && !Number.isNaN(new Date(d).getTime());
const int = (v, max) => { const n = Number(v || 0); return Number.isInteger(n) && n >= 0 && n <= max ? n : null; };

// Marketing log: what was done, where, what it cost and how many leads it brought.
export async function GET(req) {
  if (!(await isPlatformAdmin(req))) return fail("Not allowed", 403);
  const db = supabaseAdmin();
  const { data, error } = await db.from("marketing_activities").select("*").order("done_on", { ascending: false }).limit(2000);
  if (error) return fail("This page needs the database update. In Supabase open SQL Editor, paste the whole paytoken-update-all-pending.sql file and press Run, then refresh this page.", 500);
  const { data: leads } = await db.from("leads").select("created_at, source").order("created_at", { ascending: false }).limit(5000);
  return NextResponse.json({ today: indiaToday(), activities: data || [], websiteLeads: (leads || []).map((l) => ({ day: l.created_at.slice(0, 10), source: l.source })) });
}

export async function POST(req) {
  const limited = await limit(supabaseAdmin(), req, "adminmkt", { max: 100, windowSec: 3600 });
  if (limited) return limited;
  const actor = await isPlatformAdmin(req);
  if (!actor) return fail("Not allowed", 403);
  const b = await req.json().catch(() => null);
  if (!b) return fail("Invalid request");
  const db = supabaseAdmin();

  if (b.action === "delete") {
    if (!isUuid(b.id)) return fail("Invalid");
    const { error } = await db.from("marketing_activities").delete().eq("id", b.id);
    if (error) return fail("Could not delete", 500);
    await logActivity(db, actor, { action: "Deleted marketing activity", type: "marketing", id: b.id });
    return NextResponse.json({ ok: true });
  }

  const row = {
    done_on: b.doneOn && isDate(b.doneOn) ? b.doneOn : indiaToday(),
    channel: keys(CHANNELS).includes(b.channel) ? b.channel : null,
    title: cleanText(b.title, 120),
    area: cleanText(b.area, 100),
    cost: int(b.cost, 10000000),
    reach: int(b.reach, 100000000),
    leads: int(b.leads, 1000000),
    notes: cleanText(b.notes, 1000),
  };
  if (!row.channel) return fail("Pick a channel");
  if (row.title.length < 2) return fail("Describe what you did");
  if (row.cost === null || row.reach === null || row.leads === null) return fail("Cost, reach and leads must be whole numbers");

  if (b.action === "update") {
    if (!isUuid(b.id)) return fail("Invalid");
    const { error } = await db.from("marketing_activities").update(row).eq("id", b.id);
    if (error) return fail("Could not save", 500);
    await logActivity(db, actor, { action: "Edited marketing activity", type: "marketing", id: b.id, name: row.title });
    return NextResponse.json({ ok: true });
  }
  const { error } = await db.from("marketing_activities").insert(row);
  if (error) return fail("Could not save", 500);
  await logActivity(db, actor, { action: "Added marketing activity", type: "marketing", name: row.title, details: `₹${row.cost} · ${row.leads} leads` });
  return NextResponse.json({ ok: true });
}
