import { NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { isUuid } from "@/lib/format";
import { shopUser } from "@/lib/accounts";
import { selectCompat } from "@/lib/dbCompat";
import { SLOT_MS, slotNow, codeFor, codeOk, indiaDay, minutesLate, attendanceRules, toMin } from "@/lib/attendance";

export const dynamic = "force-dynamic";
const fail = (error, status = 400, code = "") => NextResponse.json({ error, ...(code ? { code } : {}) }, { status });
const SHOP_COLS = "id, name, owner_id, opens_at, closes_at, features";

// The shift for attendance: the owner's shift times, or else the shop's opening hours.
async function shiftOf(db, shop) {
  const { data } = await selectCompat((c) => db.from("shops").select(c).eq("id", shop.id).maybeSingle(), "id, shift_starts_at, shift_ends_at, late_after_min", ["shift_starts_at", "shift_ends_at", "late_after_min"]);
  const startT = data?.shift_starts_at || shop.opens_at || null, endT = data?.shift_ends_at || shop.closes_at || null;
  return { start: toMin(startT), end: toMin(endT), startT, endT, grace: Number(data?.late_after_min ?? 15) };
}

// GET ?view=code            → (owner, manager) the QR to show on the counter screen, changes every 30 s
// GET ?view=list&month=YYYY-MM → (owner, manager) everyone's shifts that month, with hours and late days
// POST { slot, code }       → (any staff) check in, or check out if already in
export async function GET(req, { params }) {
  const { shopId } = await params;
  if (!isUuid(shopId)) return fail("Invalid request");
  const db = supabaseAdmin();
  const me = await shopUser(req, db, shopId, SHOP_COLS);
  const q = new URL(req.url).searchParams;
  // Any staff member: their own day and month (no code needed to look).
  if (me && q.get("view") === "mine") {
    const day = indiaDay();
    const { data: mine, error: mErr } = await selectCompat((c) => db.from("staff_attendance").select(c).eq("shop_id", shopId).eq("user_id", me.user.id).gte("day", `${day.slice(0, 7)}-01`).order("in_at", { ascending: false }).limit(62), "id, day, in_at, out_at, left_early, breaks", ["left_early", "breaks"]);
    if (mErr) return fail("Please ask Paytoken to run the latest database update (032).", 503);
    const sh = await shiftOf(db, me.shop);
    const today = (mine || []).find((r) => r.day === day) || null;
    const days = (mine || []).filter((r) => r.out_at && !r.left_early).length;
    const tb = Array.isArray(today?.breaks) ? today.breaks : [];
    return NextResponse.json({ shop: me.shop.name, today, onBreak: tb.length > 0 && !tb[tb.length - 1].to, ...attendanceRules(sh, today), shiftStart: sh.startT ? String(sh.startT).slice(0, 5) : "", shiftEnd: sh.endT ? String(sh.endT).slice(0, 5) : "",
      month: (mine || []).map((r) => ({ ...r, minutes: r.out_at ? Math.round((new Date(r.out_at) - new Date(r.in_at)) / 60000) : null, late: minutesLate(r.in_at, sh.startT, sh.grace) })), daysCounted: days });
  }
  if (!me || !["owner", "manager"].includes(me.role)) return fail("Only the owner or a manager can see this", 403);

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
  const { data: rows, error } = await selectCompat((c) => db.from("staff_attendance").select(c).eq("shop_id", shopId).gte("day", from).lt("day", to).order("in_at", { ascending: false }).limit(3000), "id, user_id, day, in_at, out_at, left_early", ["left_early"]);
  if (error) return fail("Please ask Paytoken to run the latest database update (032).", 503);
  const { data: members } = await db.from("shop_members").select("user_id, name, email, role").eq("shop_id", shopId);
  const who = Object.fromEntries((members || []).map((x) => [x.user_id, x]));
  const sh = await shiftOf(db, me.shop);
  const start = sh.startT, grace = sh.grace;
  const shifts = (rows || []).map((r) => {
    const mins = r.out_at ? Math.round((new Date(r.out_at) - new Date(r.in_at)) / 60000) : null;
    return { ...r, name: who[r.user_id]?.name || who[r.user_id]?.email || "Staff", role: who[r.user_id]?.role || "", minutes: mins, late: minutesLate(r.in_at, start, grace) };
  });
  // Month totals per person: days present, hours, late days.
  const people = {};
  for (const s of shifts) {
    const p = (people[s.user_id] ||= { user_id: s.user_id, name: s.name, role: s.role, days: new Set(), minutes: 0, lateDays: new Set() });
    // A day counts only with an exit marked and not leaving early.
    if (s.out_at && !s.left_early) p.days.add(s.day);
    if (s.left_early) (p.earlyDays ||= new Set()).add(s.day);
    p.minutes += s.minutes || 0;
    if (s.late) p.lateDays.add(s.day);
  }
  const summary = Object.values(people).map((p) => ({ ...p, days: p.days.size, lateDays: p.lateDays.size, earlyDays: p.earlyDays?.size || 0 })).sort((a, b) => a.name.localeCompare(b.name));
  return NextResponse.json({ month, shiftStart: start ? String(start).slice(0, 5) : "", shiftEnd: sh.endT ? String(sh.endT).slice(0, 5) : "", lateAfter: grace, shifts, summary, today: indiaDay() });
}

// POST { slot, code, action: "status" | "in" | "out", early? }
// Staff scan the counter QR: "status" says what they may do; "in" marks entry, "out" marks exit.
// One shift a day: after exit, no new entry until tomorrow. Entry opens 1 hour before the shift.
// Leaving before the shift ends needs { early: true } and that day isn't counted.
export async function POST(req, { params }) {
  const { shopId } = await params;
  if (!isUuid(shopId)) return fail("Invalid request");
  const db = supabaseAdmin();
  const me = await shopUser(req, db, shopId, SHOP_COLS);
  if (!me) return fail("This login isn't staff at this shop.", 403, "notStaff");
  const b = await req.json().catch(() => ({}));
  const action = ["in", "out", "status", "break", "back"].includes(b?.action) ? b.action : "status";
  // Breaks are marked from the staff's own phone (already at the shop): no QR needed for them.
  if (!["break", "back"].includes(action) && !codeOk(shopId, b?.slot, b?.code)) return fail("This QR has expired. Scan the QR on the counter screen again.", 400, "expired");

  const now = new Date();
  const day = indiaDay(now);
  const { data: rows, error } = await selectCompat((c) => db.from("staff_attendance").select(c).eq("shop_id", shopId).eq("user_id", me.user.id).eq("day", day).order("in_at", { ascending: false }).limit(1), "id, in_at, out_at, left_early, breaks", ["left_early", "breaks"]);
  if (error) return fail("Please ask Paytoken to run the latest database update (032).", 503);
  const today = rows?.[0] || null;
  const sh = await shiftOf(db, me.shop);
  const rules = attendanceRules(sh, today, now);
  const state = { shop: me.shop.name, name: me.user.user_metadata?.name || "", today, ...rules };
  const breaks = Array.isArray(today?.breaks) ? today.breaks : [];
  const onBreak = breaks.length > 0 && !breaks[breaks.length - 1].to;
  state.onBreak = onBreak;
  if (action === "status") return NextResponse.json(state);

  // Lunch / tea break: "Going on break" and "Back from break", only between entry and exit.
  if (action === "break" || action === "back") {
    if (!today || today.out_at) return fail("Mark your entry first.", 409);
    if (!("breaks" in today)) return fail("Breaks need the latest database update (044).", 503);
    if (action === "break" && onBreak) return NextResponse.json({ ...state, onBreak: true });
    if (action === "back" && !onBreak) return NextResponse.json({ ...state, onBreak: false });
    if (action === "break" && breaks.length >= 10) return fail("Too many breaks today.", 409);
    const next = action === "break" ? [...breaks, { from: now.toISOString() }] : breaks.map((x, i) => (i === breaks.length - 1 ? { ...x, to: now.toISOString() } : x));
    const { error: bErr } = await db.from("staff_attendance").update({ breaks: next }).eq("id", today.id).is("out_at", null);
    if (bErr) return fail("Could not save. Please try again.", 500);
    return NextResponse.json({ ...state, onBreak: action === "break", today: { ...today, breaks: next }, done: action });
  }

  if (action === "in") {
    if (!rules.canIn) return NextResponse.json({ ...state, refused: true });
    const { data: row, error: insErr } = await db.from("staff_attendance").insert({ shop_id: shopId, user_id: me.user.id, day, in_at: now.toISOString() }).select("id, in_at, out_at").single();
    if (insErr) return fail("Could not save. Please try again.", 500);
    return NextResponse.json({ ...state, done: "in", at: now.toISOString(), late: minutesLate(now, sh.startT, sh.grace), today: row, canIn: false, canOut: true });
  }
  // out
  if (!rules.canOut) return NextResponse.json({ ...state, refused: true });
  if (rules.early && b?.early !== true) return NextResponse.json({ ...state, confirmEarly: true });
  const patch = { out_at: now.toISOString(), ...(rules.early ? { left_early: true } : {}), ...(onBreak ? { breaks: breaks.map((x, i) => (i === breaks.length - 1 ? { ...x, to: now.toISOString() } : x)) } : {}) };
  let { error: upErr } = await db.from("staff_attendance").update(patch).eq("id", today.id).is("out_at", null);
  if (upErr && rules.early) ({ error: upErr } = await db.from("staff_attendance").update({ out_at: patch.out_at }).eq("id", today.id).is("out_at", null));
  if (upErr) return fail("Could not save. Please try again.", 500);
  return NextResponse.json({ ...state, done: "out", at: patch.out_at, early: !!rules.early, minutes: Math.round((now - new Date(today.in_at)) / 60000), canIn: false, canOut: false, why: "doneToday" });
}
