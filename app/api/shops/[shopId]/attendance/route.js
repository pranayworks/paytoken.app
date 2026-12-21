import { NextResponse } from "next/server";
import { limit } from "@/lib/rateLimit";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { isUuid } from "@/lib/format";
import { shopUser } from "@/lib/accounts";
import { selectCompat } from "@/lib/dbCompat";
import { SLOT_MS, slotNow, codeFor, codeOk, indiaDay, minutesLate } from "@/lib/attendance";

export const dynamic = "force-dynamic";
const fail = (error, status = 400, code = "") => NextResponse.json({ error, ...(code ? { code } : {}) }, { status });
const SHOP_COLS = "id, name, owner_id, opens_at, features";

// GET ?view=code            → (owner, manager) the QR to show on the counter screen, changes every 30 s
// GET ?view=list&month=YYYY-MM → (owner, manager) everyone's shifts that month, with hours and late days
// POST { slot, code }       → (any staff) check in, or check out if already in
export async function GET(req, { params }) {
  const { shopId } = await params;
  if (!isUuid(shopId)) return fail("Invalid request");
  const db = supabaseAdmin();
  const me = await shopUser(req, db, shopId, SHOP_COLS);
  if (!me || !["owner", "manager"].includes(me.role)) return fail("Only the owner or a manager can see this", 403);
  const q = new URL(req.url).searchParams;

  if (q.get("view") === "code") {
    const slot = slotNow();
    const site = (process.env.NEXT_PUBLIC_SITE_URL || new URL(req.url).origin).replace(/\/+$/, "");
    const code = codeFor(shopId, slot);
    return NextResponse.json({ url: `${site}/attend/${shopId}?t=${slot}&c=${code}`, slot, nextInMs: SLOT_MS - (Date.now() % SLOT_MS) });
  }

  const month = /^\d{4}-\d{2}$/.test(q.get("month") || "") ? q.get("month") : indiaDay().slice(0, 7);
  const from = `${month}-01`;
  const [y, m] = month.split("-").map(Number);
  const to = new Date(Date.UTC(y, m, 1)).toISOString().slice(0, 10);
  const { data: rows, error } = await db.from("staff_attendance").select("id, user_id, day, in_at, out_at").eq("shop_id", shopId).gte("day", from).lt("day", to).order("in_at", { ascending: false }).limit(3000);
  if (error) return fail("Please ask Paytoken to run the latest database update (032).", 503);
  const { data: members } = await db.from("shop_members").select("user_id, name, email, role").eq("shop_id", shopId);
  const who = Object.fromEntries((members || []).map((x) => [x.user_id, x]));
  const { data: shift } = await selectCompat((c) => db.from("shops").select(c).eq("id", shopId).maybeSingle(), "id, shift_starts_at, late_after_min", ["shift_starts_at", "late_after_min"]);
  const start = shift?.shift_starts_at || me.shop.opens_at || null;
  const grace = Number(shift?.late_after_min ?? 15);
  const shifts = (rows || []).map((r) => {
    const mins = r.out_at ? Math.round((new Date(r.out_at) - new Date(r.in_at)) / 60000) : null;
    return { ...r, name: who[r.user_id]?.name || who[r.user_id]?.email || "Staff", role: who[r.user_id]?.role || "", minutes: mins, late: minutesLate(r.in_at, start, grace) };
  });
  // Month totals per person: days present, hours, late days.
  const people = {};
  for (const s of shifts) {
    const p = (people[s.user_id] ||= { user_id: s.user_id, name: s.name, role: s.role, days: new Set(), minutes: 0, lateDays: new Set() });
    p.days.add(s.day);
    p.minutes += s.minutes || 0;
    if (s.late) p.lateDays.add(s.day);
  }
  const summary = Object.values(people).map((p) => ({ ...p, days: p.days.size, lateDays: p.lateDays.size })).sort((a, b) => a.name.localeCompare(b.name));
  return NextResponse.json({ month, shiftStart: start ? String(start).slice(0, 5) : "", lateAfter: grace, shifts, summary, today: indiaDay() });
}

export async function POST(req, { params }) {
  const limited = await limit(supabaseAdmin(), req, "attend", { max: 30, windowSec: 600 });
  if (limited) return limited;
  const { shopId } = await params;
  if (!isUuid(shopId)) return fail("Invalid request");
  const db = supabaseAdmin();
  const me = await shopUser(req, db, shopId, SHOP_COLS);
  if (!me) return fail("This login isn't staff at this shop.", 403, "notStaff");
  const b = await req.json().catch(() => ({}));
  if (!codeOk(shopId, b?.slot, b?.code)) return fail("This QR has expired. Scan the QR on the counter screen again.", 400, "expired");

  const now = new Date();
  const since = new Date(now.getTime() - 16 * 3600000).toISOString();
  const { data: open, error } = await db.from("staff_attendance").select("id, in_at").eq("shop_id", shopId).eq("user_id", me.user.id).is("out_at", null).gte("in_at", since).order("in_at", { ascending: false }).limit(1);
  if (error) return fail("Please ask Paytoken to run the latest database update (032).", 503);
  const cur = open?.[0];
  if (cur) {
    // A second scan within 2 minutes is a double scan, not a check-out.
    if (now - new Date(cur.in_at) < 2 * 60000) return NextResponse.json({ action: "already", at: cur.in_at });
    await db.from("staff_attendance").update({ out_at: now.toISOString() }).eq("id", cur.id).is("out_at", null);
    return NextResponse.json({ action: "out", at: now.toISOString(), minutes: Math.round((now - new Date(cur.in_at)) / 60000), shop: me.shop.name });
  }
  const { error: insErr } = await db.from("staff_attendance").insert({ shop_id: shopId, user_id: me.user.id, day: indiaDay(now), in_at: now.toISOString() });
  if (insErr) return fail("Could not save. Please try again.", 500);
  return NextResponse.json({ action: "in", at: now.toISOString(), shop: me.shop.name });
}
