// Shop photo upload, and customers asking for a table from the menu.
import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { db, resetDb, fakeUsers, fakeStorage } from "./fakeDb.mjs";
import { slotDate, slotProblem, takesBookings } from "../../lib/booking.js";

process.env.SUPABASE_SERVICE_ROLE_KEY = "test-service-key-1234567890";
const reserve = await import("../../app/api/shops/[shopId]/reserve/route.js");
const cover = await import("../../app/api/shops/[shopId]/cover/route.js");
const SHOP = "66666666-5555-4666-8777-888888888888";
const JPG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(500, 1)]);
const day = (n) => new Date(Date.now() + 5.5 * 3600000 + n * 86400000).toISOString().slice(0, 10);
let ip = 1;

beforeEach(() => {
  resetDb();
  db.table_reservations = [];
  ip += 1;
  fakeUsers["owner-token"] = { id: "owner-1", email: "o@example.com" };
  fakeUsers["mgr-token"] = { id: "mgr-1", email: "m@example.com" };
  fakeUsers["waiter-token"] = { id: "w-1", email: "w@example.com" };
  db.shops.push({ id: SHOP, name: "Ravi Hotel", owner_id: "owner-1", table_count: 8, features: ["tables"], suspended: false, opens_at: "07:00", closes_at: "22:00", closed_days: [], bookings_on: true, cover_url: null });
  db.shop_members.push({ shop_id: SHOP, user_id: "mgr-1", role: "manager" }, { shop_id: SHOP, user_id: "w-1", role: "waiter" });
});
const ask = async (body, myIp = ip) => {
  const res = await reserve.POST(new Request(`https://x.test/api/shops/${SHOP}/reserve`, { method: "POST", headers: { "content-type": "application/json", "x-forwarded-for": `10.7.0.${myIp}` }, body: JSON.stringify(body) }), { params: Promise.resolve({ shopId: SHOP }) });
  return { status: res.status, json: await res.json() };
};
const look = async (id, c) => {
  const res = await reserve.GET(new Request(`https://x.test/api/shops/${SHOP}/reserve?id=${id}&c=${c}`), { params: Promise.resolve({ shopId: SHOP }) });
  return { status: res.status, json: await res.json() };
};
const good = (x = {}) => ({ name: "Priya", phone: "9876543210", guests: 4, date: day(1), time: "19:30", note: "Birthday", ...x });

test("booking rules: real 15-minute slots, not too soon or far, only when open", () => {
  assert.ok(slotDate(day(1), "19:30"));
  for (const [d, t] of [[day(1), "19:20"], [day(1), "24:00"], ["2026-02-30", "10:00"], ["tomorrow", "10:00"], [day(1), ""]]) assert.equal(slotDate(d, t), null, `${d} ${t}`);
  const shop = { opens_at: "07:00", closes_at: "22:00", closed_days: [] };
  assert.equal(slotProblem(shop, slotDate(day(1), "19:30")), "");
  assert.equal(slotProblem(shop, slotDate(day(1), "23:00")), "closed");
  assert.equal(slotProblem(shop, slotDate(day(40), "10:00")), "tooFar");
  assert.equal(slotProblem(shop, new Date(Date.now() + 5 * 60000)), "tooSoon");
  assert.equal(takesBookings({ table_count: 3, bookings_on: true }, true), true);
  assert.equal(takesBookings({ table_count: 0 }, true), false);
  assert.equal(takesBookings({ table_count: 3, bookings_on: false }, true), false);
  assert.equal(takesBookings({ table_count: 3 }, false), false);
});

test("customer asks for a table: saved as a request, and can check its status", async () => {
  const r = await ask(good({ name: " <b>Priya</b> ", note: "see www.spam.in window seat" }));
  assert.equal(r.status, 200, JSON.stringify(r.json));
  const row = db.table_reservations[0];
  assert.equal(row.status, "requested");
  assert.equal(row.source, "customer");
  assert.equal(row.guests, 4);
  assert.equal(row.name, "b Priya /b");
  assert.ok(!/spam/.test(row.note));
  row.access_code = r.json.code || "code123";
  const s = await look(r.json.id, row.access_code);
  assert.equal(s.status, 200);
  assert.equal(s.json.status, "requested");
  row.status = "booked"; row.table_no = 3;
  assert.deepEqual([(await look(r.json.id, row.access_code)).json.status, (await look(r.json.id, row.access_code)).json.table], ["booked", 3]);
  assert.equal((await look(r.json.id, "wrong")).status, 404, "needs the code");
});

test("bad details refused", async () => {
  for (const [x, code] of [[{ name: "" }, "name"], [{ phone: "12345" }, "phone"], [{ phone: "5876543210" }, "phone"], [{ guests: 0 }, "guests"], [{ guests: 21 }, "guests"], [{ guests: 2.5 }, "guests"], [{ time: "23:30" }, "closed"], [{ date: day(45) }, "tooFar"], [{ time: "19:10" }, "badTime"]]) {
    const r = await ask(good(x));
    assert.equal(r.status, 400, JSON.stringify(x));
    assert.equal(r.json.code, code, JSON.stringify(x));
  }
  assert.equal(db.table_reservations.length, 0);
});

test("shops without tables, or with booking turned off, say so", async () => {
  db.shops[0].bookings_on = false;
  assert.equal((await ask(good())).json.code, "off");
  db.shops[0].bookings_on = true; db.shops[0].table_count = 0;
  assert.equal((await ask(good())).json.code, "off");
  db.shops[0].table_count = 8; db.shops[0].features = ["staff"];
  assert.equal((await ask(good())).json.code, "off");
});

test("spam guard: 3 an hour per network, 2 waiting per number", async () => {
  assert.equal((await ask(good({ phone: "9000000001" }))).status, 200);
  assert.equal((await ask(good({ phone: "9000000002" }))).status, 200);
  assert.equal((await ask(good({ phone: "9000000003" }))).status, 200);
  assert.equal((await ask(good({ phone: "9000000004" }))).status, 429);
  assert.equal((await ask(good({ phone: "9000000001" }), 200)).status, 200);
  assert.equal((await ask(good({ phone: "9000000001" }), 201)).status, 429, "third waiting request for one number");
});

test("shop photo: owner or manager uploads, changes, removes; old file deleted; others can't", async () => {
  const up = (token, body = JPG, method = "POST") => cover[method](new Request(`https://x.test/api/shops/${SHOP}/cover`, { method, body: method === "POST" ? body : undefined, headers: { "content-type": "image/jpeg", ...(token ? { authorization: `Bearer ${token}` } : {}) } }), { params: Promise.resolve({ shopId: SHOP }) }).then(async (r) => ({ status: r.status, json: await r.json() }));
  assert.equal((await up(null)).status, 401);
  assert.equal((await up("waiter-token")).status, 403);
  const a = await up("owner-token");
  assert.equal(a.status, 200, JSON.stringify(a.json));
  assert.match(db.shops[0].cover_url, /menu-photos\/66666666-5555-4666-8777-888888888888\/cover-[0-9a-f]+\.jpg$/);
  const first = db.shops[0].cover_url;
  assert.equal((await up("mgr-token")).status, 200);
  assert.notEqual(db.shops[0].cover_url, first);
  assert.equal(Object.keys(fakeStorage).filter((k) => k.includes("/cover-")).length, 1, "old photo removed");
  assert.equal((await up("owner-token", Buffer.from("not an image at all"))).status, 400);
  assert.equal((await up("owner-token", Buffer.alloc(1024 * 1024 + 10, 0xff))).status, 413);
  assert.equal((await up("owner-token", undefined, "DELETE")).status, 200);
  assert.equal(db.shops[0].cover_url, null);
  assert.equal(Object.keys(fakeStorage).filter((k) => k.includes("/cover-")).length, 0);
});
