// Staff attendance by QR: only a fresh code from the shop's counter screen works, first scan = in, next = out.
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

test("a fresh code checks in, a later scan checks out; old, future or made-up codes don't work", async () => {
  const slot = slotNow();
  assert.equal((await scan({ slot, code: "000000000000" })).json.code, "expired");
  assert.equal((await scan({ slot: slot - 5, code: codeFor(SHOP, slot - 5) })).json.code, "expired", "a photo from 2+ minutes ago");
  assert.equal((await scan({ slot: slot + 1, code: codeFor(SHOP, slot + 1) })).json.code, "expired");
  assert.equal((await scan({ slot, code: codeFor(SHOP, slot) }, "stranger-token")).status, 403, "not staff here");

  let r = await scan({ slot, code: codeFor(SHOP, slot) });
  assert.equal(r.json.action, "in");
  assert.equal(db.staff_attendance.length, 1);
  r = await scan({ slot, code: codeFor(SHOP, slot) });
  assert.equal(r.json.action, "already", "a double scan isn't a check-out");
  db.staff_attendance[0].in_at = new Date(Date.now() - 8 * 3600000).toISOString();
  r = await scan({ slot, code: codeFor(SHOP, slot) });
  assert.equal(r.json.action, "out");
  assert.ok(r.json.minutes >= 479);
  assert.ok(db.staff_attendance[0].out_at);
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
