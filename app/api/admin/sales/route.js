import { NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { isPlatformAdmin } from "@/lib/admin";
import { logActivity } from "@/lib/activity";
import { cleanText } from "@/lib/secure";
import { isUuid } from "@/lib/format";
import { indiaToday } from "@/lib/dates";
import { TYPE_KEYS } from "@/lib/businessTypes";
import { PROSPECT_STATUSES, PROSPECT_SOURCES, keys } from "@/lib/salesConfig";
import { teamPush } from "@/lib/teamPush";

export const dynamic = "force-dynamic";
const fail = (message, status = 400) => NextResponse.json({ error: message }, { status });
const isDate = (d) => typeof d === "string" && /^\d{4}-\d{2}-\d{2}$/.test(d) && !Number.isNaN(new Date(d).getTime());
const isPhone = (p) => typeof p === "string" && /^[6-9]\d{9}$/.test(p);

// Field visits: shops to visit, their status, follow-ups and every visit made.
export async function GET(req) {
  if (!(await isPlatformAdmin(req))) return fail("Not allowed", 403);
  const db = supabaseAdmin();
  const { data: prospects, error } = await db.from("prospects").select("*").order("updated_at", { ascending: false }).limit(2000);
  if (error) return fail("This page needs the database update. In Supabase open SQL Editor, paste the whole paytoken-update-all-pending.sql file and press Run, then refresh this page.", 500);
  const since = new Date(Date.now() - 120 * 86400000).toISOString().slice(0, 10);
  const { data: visits } = await db.from("prospect_visits").select("id, prospect_id, visited_on, note").gte("visited_on", since).order("visited_on", { ascending: false }).limit(5000);
  const { data: settings } = await db.from("admin_settings").select("key, value");
  return NextResponse.json({ today: indiaToday(), prospects: prospects || [], visits: visits || [], settings: Object.fromEntries((settings || []).map((s) => [s.key, s.value])) });
}

function fields(b, partial) {
  const p = {};
  const has = (k) => b[k] !== undefined;
  if (!partial || has("shopName")) { p.shop_name = cleanText(b.shopName, 100); if (p.shop_name.length < 2) return "Enter the shop name"; }
  if (has("ownerName")) p.owner_name = cleanText(b.ownerName, 80);
  if (has("phone")) { const ph = String(b.phone || "").replace(/\D/g, "").slice(-10); if (ph && !isPhone(ph)) return "Enter a valid 10-digit phone, or leave it empty"; p.phone = ph; }
  if (has("area")) p.area = cleanText(b.area, 100);
  if (has("businessType")) { if (!TYPE_KEYS.includes(b.businessType)) return "Invalid type"; p.business_type = b.businessType; }
  if (has("status")) { if (!keys(PROSPECT_STATUSES).includes(b.status)) return "Invalid status"; p.status = b.status; }
  if (has("source")) { if (!keys(PROSPECT_SOURCES).includes(b.source)) return "Invalid source"; p.source = b.source; }
  if (has("expectedValue")) { const v = Number(b.expectedValue || 0); if (!Number.isInteger(v) || v < 0 || v > 10000000) return "Invalid amount"; p.expected_value = v; }
  if (has("nextFollowUp")) { if (b.nextFollowUp && !isDate(b.nextFollowUp)) return "Invalid follow-up date"; p.next_follow_up = b.nextFollowUp || null; }
  if (has("notes")) p.notes = cleanText(b.notes, 4000);
  if (has("lostReason")) p.lost_reason = cleanText(b.lostReason, 200);
  return p;
}

export async function POST(req) {
  const actor = await isPlatformAdmin(req);
  if (!actor) return fail("Not allowed", 403);
  const b = await req.json().catch(() => null);
  if (!b || typeof b.action !== "string") return fail("Invalid request");
  const db = supabaseAdmin();
  const now = new Date().toISOString();

  if (b.action === "setTarget") {
    const v = Number(b.value);
    if (!["visits_per_week", "clients_target"].includes(b.key) || !Number.isInteger(v) || v < 0 || v > 10000) return fail("Invalid target");
    const { error } = await db.from("admin_settings").upsert({ key: b.key, value: String(v), updated_at: now });
    if (error) return fail("Could not save", 500);
    await logActivity(db, actor, { action: "Changed target", type: "setting", name: b.key === "clients_target" ? "Clients goal" : "Visits per week", details: String(v) });
    return NextResponse.json({ ok: true });
  }

  if (b.action === "create") {
    const p = fields(b, false);
    if (typeof p === "string") return fail(p);
    const visitedNow = b.visitedNow === true;
    if (visitedNow) { p.visit_count = 1; p.last_visited_on = indiaToday(); if (!b.status) p.status = "visited"; }
    const { data, error } = await db.from("prospects").insert(p).select("id").single();
    if (error) return fail("Could not save", 500);
    if (visitedNow) await db.from("prospect_visits").insert({ prospect_id: data.id, note: cleanText(b.visitNote, 500) });
    await logActivity(db, actor, { action: visitedNow ? "Added shop & logged visit" : "Added shop to visit", type: "prospect", id: data.id, name: p.shop_name });
    if (visitedNow) await teamPush(db, { title: "📍 Field visit logged", body: [p.shop_name, cleanText(b.visitNote, 100)].filter(Boolean).join(" · "), url: "/admin/visits", tag: `visit-${data.id}` });
    return NextResponse.json({ ok: true, id: data.id });
  }

  if (!isUuid(b.id)) return fail("Invalid shop");
  const { data: cur } = await db.from("prospects").select("id, shop_name, visit_count, status").eq("id", b.id).maybeSingle();
  if (!cur) return fail("Not found", 404);

  if (b.action === "update") {
    const p = fields(b, true);
    if (typeof p === "string") return fail(p);
    const { error } = await db.from("prospects").update({ ...p, updated_at: now }).eq("id", cur.id);
    if (error) return fail("Could not save", 500);
    await logActivity(db, actor, { action: "Edited prospect", type: "prospect", id: cur.id, name: cur.shop_name, details: p.status && p.status !== cur.status ? `status: ${cur.status} → ${p.status}` : "" });
    return NextResponse.json({ ok: true });
  }
  if (b.action === "logVisit") {
    const day = b.visitedOn && isDate(b.visitedOn) ? b.visitedOn : indiaToday();
    const { error } = await db.from("prospect_visits").insert({ prospect_id: cur.id, visited_on: day, note: cleanText(b.note, 500) });
    if (error) return fail("Could not save the visit", 500);
    const patch = { visit_count: (cur.visit_count || 0) + 1, last_visited_on: day, updated_at: now };
    if (cur.status === "to_visit") patch.status = "visited";
    if (b.nextFollowUp !== undefined) { if (b.nextFollowUp && !isDate(b.nextFollowUp)) return fail("Invalid follow-up date"); patch.next_follow_up = b.nextFollowUp || null; }
    if (b.status && keys(PROSPECT_STATUSES).includes(b.status)) patch.status = b.status;
    await db.from("prospects").update(patch).eq("id", cur.id);
    await logActivity(db, actor, { action: "Logged visit", type: "prospect", id: cur.id, name: cur.shop_name, details: cleanText(b.note, 200) });
    await teamPush(db, { title: "📍 Field visit logged", body: [cur.shop_name, cleanText(b.note, 100)].filter(Boolean).join(" · "), url: "/admin/visits", tag: `visit-${cur.id}` });
    return NextResponse.json({ ok: true });
  }
  if (b.action === "delete") {
    const { error } = await db.from("prospects").delete().eq("id", cur.id);
    if (error) return fail("Could not delete", 500);
    await logActivity(db, actor, { action: "Deleted prospect", type: "prospect", id: cur.id, name: cur.shop_name });
    return NextResponse.json({ ok: true });
  }
  return fail("Unknown action");
}
