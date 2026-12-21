// Staff attendance by QR: only a fresh code from the shop's counter screen works; Mark entry, then Mark exit.
import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { db, resetDb, fakeUsers } from "./fakeDb.mjs";

process.env.SUPABASE_SERVICE_ROLE_KEY = "test-service-key-1234567890";
const route = await import("../../app/api/shops/[shopId]/attendance/route.js");
const { codeFor, slotNow, minutesLate } = await import("../../lib/attendance.js");

const SHOP = "88888888-9999-4aaa-bbbb-000000000001";
beforeEach(() => {
  resetDb();
  db.staff_attendance = [];
  fakeUsers["owner-token"] = { id: "owner-1" };
  fakeUsers["waiter-token"] = { id: "waiter-1" };
  fakeUsers["stranger-token"] = { id: "x-9" };
  db.shops.push({ id: SHOP, name: "Ravi Hotel", owner_id: "owner-1", opens_at: "09:00", features: ["staff"] });
  db.shop_members.push({ id: "m1", shop_id: SHOP, user_id: "waiter-1", role: "waiter", name: "Suresh" });
});
const res = async (r) => ({ status: r.status, json: await r.json() });
const get = (q, token = "owner-token") => route.GET(new Request(`https://x.test/api/shops/${SHOP}/attendance${q}`, { headers: { authorization: `Bearer ${token}` } }), { params: Promise.resolve({ shopId: SHOP }) }).then(res);
const scan = (body, token = "waiter-token") => route.POST(new Request(`https://x.test/api/shops/${SHOP}/attendance`, { method: "POST", headers: { "content-type": "application/json", authorization: `Bearer ${token}` }, body: JSON.stringify(body) }), { params: Promise.resolve({ shopId: SHOP }) }).then(res);

test("only the owner or a manager can show the counter QR", async () => {
  const r = await get("?view=code");
  assert.equal(r.status, 200);
  assert.match(r.json.url, new RegExp(`/attend/${SHOP}\\?t=\\d+&c=[0-9a-f]{12}$`));
  assert.equal((await get("?view=code", "waiter-token")).status, 403, "a waiter can't make codes for themselves");
});

test("entry then exit with a fresh code; one shift a day; old, future or made-up codes don't work", async () => {
  db.shops[0].opens_at = null; // no shift times: entry and exit any time
  const slot = slotNow();
  const c = (s = slot) => ({ slot: s, code: codeFor(SHOP, s) });
  assert.equal((await scan({ slot, code: "000000000000", action: "in" })).json.code, "expired");
  assert.equal((await scan({ ...c(slot - 11), action: "in" })).json.code, "expired", "a photo from 5+ minutes ago");
  assert.equal((await scan({ ...c(slot + 1), action: "in" })).json.code, "expired");
  assert.equal((await scan({ ...c(), action: "in" }, "stranger-token")).status, 403, "not staff here");
  // a code from 3 minutes ago still works (time to sign in)
  let r = await scan({ ...c(slot - 6), action: "status" });
  assert.equal(r.json.canIn, true);
  assert.equal(r.json.canOut, false);
  r = await scan({ ...c(), action: "in" });
  assert.equal(r.json.done, "in");
  assert.equal(db.staff_attendance.length, 1);
  r = await scan({ ...c(), action: "in" });
  assert.equal(r.json.refused, true, "a second entry isn't saved");
  assert.equal(db.staff_attendance.length, 1);
  db.staff_attendance[0].in_at = new Date(Date.now() - 8 * 3600000).toISOString();
  r = await scan({ ...c(), action: "out" });
  assert.equal(r.json.done, "out");
  assert.ok(r.json.minutes >= 479);
  assert.ok(db.staff_attendance[0].out_at);
  // after exit: no new entry today
  r = await scan({ ...c(), action: "status" });
  assert.equal(r.json.why, "doneToday");
  assert.equal((await scan({ ...c(), action: "in" })).json.refused, true);
  assert.equal(db.staff_attendance.length, 1);
});

test("shift rules: entry opens 1 hour before the shift, closes at the shift end; leaving early must be confirmed and isn't counted", async () => {
  const { attendanceRules } = await import("../../lib/attendance.js");
  const at = (hhmm) => new Date(`2026-12-22T${hhmm}:00+05:30`);
  const shift = { start: 9 * 60, end: 21 * 60 };
  assert.equal(attendanceRules(shift, null, at("07:30")).why, "tooEarly");
  assert.equal(attendanceRules(shift, null, at("07:30")).opensAt, "8:00 am");
  assert.equal(attendanceRules(shift, null, at("08:05")).canIn, true);
  assert.equal(attendanceRules(shift, null, at("21:05")).why, "shiftOver");
  const working = { id: "x", in_at: "2026-12-22T03:30:00Z", out_at: null };
  assert.equal(attendanceRules(shift, working, at("18:00")).early, true);
  assert.equal(attendanceRules(shift, working, at("20:55")).early, false, "within 10 minutes of the end is fine");
  assert.equal(attendanceRules(shift, { ...working, out_at: "x" }, at("20:00")).why, "doneToday");
  assert.equal(attendanceRules({ start: null, end: null }, null, at("03:00")).canIn, true, "no shift set: any time");
});

test("leaving early through the API: first asks to confirm, then saves it as left early, and the day isn't counted", async () => {
  // a shift that ends in 2 hours from now (India time)
  const ist = new Date(Date.now() + 5.5 * 3600000);
  const hhmm = (d) => `${String(d.getUTCHours()).padStart(2, "0")}:${String(d.getUTCMinutes()).padStart(2, "0")}`;
  const later = new Date(ist.getTime() + 2 * 3600000), before = new Date(ist.getTime() - 30 * 60000);
  if (later.getUTCDate() !== ist.getUTCDate() || before.getUTCDate() !== ist.getUTCDate()) return; // near midnight: skip
  db.shops[0].opens_at = hhmm(before);
  db.shops[0].closes_at = hhmm(later);
  const slot = slotNow();
  const c = { slot, code: codeFor(SHOP, slot) };
  assert.equal((await scan({ ...c, action: "in" })).json.done, "in");
  let r = await scan({ ...c, action: "out" });
  assert.equal(r.json.confirmEarly, true);
  assert.equal(db.staff_attendance[0].out_at ?? null, null, "nothing saved before they confirm");
  r = await scan({ ...c, action: "out", early: true });
  assert.equal(r.json.done, "out");
  assert.equal(db.staff_attendance[0].left_early, true);
  const list = await get(`?view=list&month=${db.staff_attendance[0].day.slice(0, 7)}`);
  assert.equal(list.json.summary[0].days, 0, "a day left early isn't counted");
  assert.equal(list.json.summary[0].earlyDays, 1);
});

test("the owner sees hours and late days; late counts after the shift start plus the grace minutes", async () => {
  // 09:40 India time = 04:10 UTC
  const day = new Date().toISOString().slice(0, 7) + "-05";
  db.staff_attendance.push({ id: "a1", shop_id: SHOP, user_id: "waiter-1", day, in_at: `${day}T04:10:00Z`, out_at: `${day}T12:10:00Z` });
  const r = await get(`?view=list&month=${day.slice(0, 7)}`);
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.equal(r.json.shifts[0].name, "Suresh");
  assert.equal(r.json.shifts[0].minutes, 480);
  assert.equal(r.json.shifts[0].late, 40);
  assert.deepEqual(r.json.summary.map((p) => [p.name, p.days, p.minutes, p.lateDays]), [["Suresh", 1, 480, 1]]);
  assert.equal(minutesLate(`${day}T03:40:00Z`, "09:00", 15), 0, "09:10 is within 15 minutes");
});
