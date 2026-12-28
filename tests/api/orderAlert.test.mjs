// New-order alerts on staff phones (web push), sent once per paid order, from every way an order gets paid.
import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { db, resetDb, fakeUsers } from "./fakeDb.mjs";

process.env.SUPABASE_SERVICE_ROLE_KEY = "test-service-key-1234567890";
const { newOrderAlert, alertText } = await import("../../lib/orderAlert.js");
const alerts = await import("../../app/api/shops/[shopId]/alerts/route.js");
const orders = await import("../../app/api/orders/route.js");
const SHOP = "77777777-5555-4666-8777-888888888888";
const SUB = (n) => ({ endpoint: `https://fcm.googleapis.com/fcm/send/phone${n}`, keys: { p256dh: "BK" + "a".repeat(80), auth: "auth" + n } });
const wait = () => new Promise((r) => setTimeout(r, 30));

beforeEach(() => {
  resetDb();
  db.staff_push_subs = [];
  db.app_secrets = [];
  globalThis.webPush = { ok: true };
  globalThis.webPushSent.length = 0;
  fakeUsers["owner-token"] = { id: "owner-1", email: "o@example.com" };
  fakeUsers["kitchen-token"] = { id: "k-1", email: "k@example.com" };
  fakeUsers["stranger"] = { id: "x-1", email: "x@example.com" };
  db.shops.push({ id: SHOP, name: "Ravi Tea", owner_id: "owner-1", payment_mode: "test", accepting_orders: true, allow_cash: true, features: [] });
  db.shop_members.push({ shop_id: SHOP, user_id: "k-1", role: "kitchen" });
  db.menu_items.push({ id: "tea", shop_id: SHOP, name: "Tea", category: "Tea", price: 12, available: true, counter_only: false });
});
const sub = async (token, body, method = "POST") => {
  const res = await alerts[method](new Request(`https://x.test/api/shops/${SHOP}/alerts`, { method, headers: { "content-type": "application/json", ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: JSON.stringify(body) }), { params: Promise.resolve({ shopId: SHOP }) });
  return { status: res.status, json: await res.json() };
};

test("alert words: token, amount, items, cash and table notes", () => {
  const t = alertText({ token: 42, amount: 45, items: [{ name: "Tea", qty: 2 }, { name: "Samosa", qty: 1 }, { name: "Gone", qty: 0 }], payment_mode: "cash", table_no: 3 });
  assert.equal(t.title, "🔔 New order · Token #42");
  assert.equal(t.body, "₹45 · 2× Tea, 1× Samosa · 🍽️ Table 3 · 💵 collect cash");
});

test("staff turn alerts on for a phone (with a test buzz); others can't", async () => {
  assert.equal((await sub(null, { sub: SUB(1) })).status, 401);
  assert.equal((await sub("stranger", { sub: SUB(1) })).status, 401);
  assert.equal((await sub("owner-token", { sub: { endpoint: "https://evil.example/x", keys: { p256dh: "a", auth: "b" } } })).status, 400);
  const r = await sub("kitchen-token", { sub: SUB(1), device: "Redmi Note 12", test: true });
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.equal(db.staff_push_subs.length, 1);
  assert.equal(globalThis.webPushSent[0].payload.title, "🔔 Order alerts are ON");
  await sub("kitchen-token", { sub: SUB(1) }); // same phone again: still one row
  assert.equal(db.staff_push_subs.length, 1);
  assert.equal((await sub("kitchen-token", { endpoint: SUB(1).endpoint }, "DELETE")).status, 200);
  assert.equal(db.staff_push_subs.length, 0);
});

test("a paid order buzzes every subscribed phone once; dead phones are removed", async () => {
  db.staff_push_subs.push({ id: "s1", shop_id: SHOP, user_id: "owner-1", endpoint: SUB(1).endpoint, sub: SUB(1), fails: 0 }, { id: "s2", shop_id: SHOP, user_id: "k-1", endpoint: SUB(2).endpoint, sub: SUB(2), fails: 0 }, { id: "s3", shop_id: "other", user_id: "z", endpoint: SUB(3).endpoint, sub: SUB(3), fails: 0 });
  globalThis.webPush = { ok: true, gone: [SUB(2).endpoint] };
  db.orders.push({ id: "aaaaaaaa-0000-4000-8000-000000000001", shop_id: SHOP, token: 7, amount: 24, status: "paid", payment_mode: "test", items: [{ name: "Tea", qty: 2, price: 12 }] });
  assert.equal(await newOrderAlert(db.__client || (await import("./fakeDb.mjs")).supabaseAdmin(), "aaaaaaaa-0000-4000-8000-000000000001"), 1);
  assert.deepEqual(globalThis.webPushSent.map((s) => s.endpoint), [SUB(1).endpoint], "only this shop's working phone");
  assert.equal(globalThis.webPushSent[0].payload.url.endsWith(`/dashboard/${SHOP}/kot`), true);
  assert.deepEqual(db.staff_push_subs.map((s) => s.id).sort(), ["s1", "s3"], "the gone phone was removed");
  assert.equal(await newOrderAlert((await import("./fakeDb.mjs")).supabaseAdmin(), "aaaaaaaa-0000-4000-8000-000000000001"), 0, "never twice for one order");
  assert.equal(globalThis.webPushSent.length, 1);
});

test("unpaid orders don't buzz", async () => {
  db.staff_push_subs.push({ id: "s1", shop_id: SHOP, user_id: "owner-1", endpoint: SUB(1).endpoint, sub: SUB(1), fails: 0 });
  db.orders.push({ id: "aaaaaaaa-0000-4000-8000-000000000002", shop_id: SHOP, token: null, amount: 24, status: "awaiting_payment", payment_mode: "cashfree", items: [] });
  assert.equal(await newOrderAlert((await import("./fakeDb.mjs")).supabaseAdmin(), "aaaaaaaa-0000-4000-8000-000000000002"), 0);
  assert.equal(globalThis.webPushSent.length, 0);
});

test("a customer's cash order buzzes the staff right away", async () => {
  db.staff_push_subs.push({ id: "s1", shop_id: SHOP, user_id: "owner-1", endpoint: SUB(1).endpoint, sub: SUB(1), fails: 0 });
  const res = await orders.POST(new Request("https://x.test/api/orders", { method: "POST", headers: { "content-type": "application/json", "x-forwarded-for": "10.8.8.8" }, body: JSON.stringify({ shopId: SHOP, lines: [{ itemId: "tea", qty: 2 }], pay: "cash" }) }));
  assert.equal(res.status, 200);
  await wait();
  assert.equal(globalThis.webPushSent.length, 1);
  assert.match(globalThis.webPushSent[0].payload.body, /₹24 · 2× Tea · 💵 collect cash/);
});

test("customer who allowed alerts gets 'Paid · Token #' right away", async () => {
  const cust = { endpoint: "https://fcm.googleapis.com/fcm/send/customer", keys: { p256dh: "BK" + "c".repeat(80), auth: "cust" } };
  db.orders.push({ id: "aaaaaaaa-0000-4000-8000-000000000009", shop_id: SHOP, token: 12, amount: 30, status: "paid", payment_mode: "test", items: [{ name: "Tea", qty: 1, price: 30 }], push_sub: cust, access_code: "abc" });
  await newOrderAlert((await import("./fakeDb.mjs")).supabaseAdmin(), "aaaaaaaa-0000-4000-8000-000000000009");
  const p = globalThis.webPushSent.find((s) => s.endpoint === cust.endpoint);
  assert.ok(p, "customer buzzed");
  assert.equal(p.payload.title, "✅ Paid ₹30 · Token #12");
  assert.match(p.payload.url, /\/s\/77777777-5555-4666-8777-888888888888\/o\/aaaaaaaa-0000-4000-8000-000000000009\?c=abc$/);
});

test("safety net: a ready alert that never went out is sent by the 5-minute sweep, once", async () => {
  const { counterSweep } = await import("../../lib/counterSweep.js");
  const cust = { endpoint: "https://fcm.googleapis.com/fcm/send/customer2", keys: { p256dh: "BK" + "d".repeat(80), auth: "cust2" } };
  const readyAt = new Date(Date.now() - 3 * 60000).toISOString();
  db.orders.push({ id: "aaaaaaaa-0000-4000-8000-000000000010", shop_id: SHOP, token: 13, amount: 12, status: "paid", payment_mode: "test", items: [], push_sub: cust, access_code: "x", ready_at: readyAt, ready_sent: null, paid_at: new Date().toISOString(), shops: { name: "Ravi Tea" } });
  const db2 = (await import("./fakeDb.mjs")).supabaseAdmin();
  const r = await counterSweep(db2);
  assert.equal(r.readyResent, 1);
  assert.equal(globalThis.webPushSent.filter((s) => s.endpoint === cust.endpoint).length, 1);
  assert.equal((await counterSweep(db2)).readyResent, 0, "not twice");
});
