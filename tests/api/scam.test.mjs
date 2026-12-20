// Scam and abuse tests for the API routes, run against the real route code with an
// in-memory database and fake payment gateways.
// Run: node --import ./tests/api/register.mjs --test tests/api/scam.test.mjs
import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { db, resetDb } from "./fakeDb.mjs";

process.env.SUPABASE_SERVICE_ROLE_KEY = "test-service-key-1234567890";
process.env.NEXT_PUBLIC_SITE_URL = "https://example.test";

const orders = await import("../../app/api/orders/route.js");
const status = await import("../../app/api/orders/[orderId]/route.js");
const testPay = await import("../../app/api/orders/[orderId]/test-pay/route.js");
const feedback = await import("../../app/api/orders/[orderId]/feedback/route.js");
const cfHook = await import("../../app/api/cashfree/webhook/route.js");
const menu = await import("../../app/api/shops/[shopId]/menu/route.js");

const SHOP = "aaaaaaaa-0000-4000-8000-000000000001";
const LIVE = "bbbbbbbb-0000-4000-8000-000000000002";
const OTHER = "cccccccc-0000-4000-8000-000000000003";
let ip = 0;

beforeEach(() => {
  resetDb();
  globalThis.cashfreeStatus = {};
  db.shops.push(
    { id: SHOP, name: "Natures kitchen", area: "", payment_mode: "test", accepting_orders: true, created_by: "o1", google_review_url: null },
    { id: LIVE, name: "Live shop", area: "", payment_mode: "cashfree", accepting_orders: true, google_review_url: "https://g.page/r/x/review", cf_vendor_id: "PT_live", cf_vendor_status: "ACTIVE", split_percent: 100 },
    { id: OTHER, name: "Other shop", area: "", payment_mode: "test", accepting_orders: true },
  );
  db.menu_items.push(
    { id: "tea", shop_id: SHOP, name: "Tea", price: 12, available: true, counter_only: false },
    { id: "cig", shop_id: SHOP, name: "Cigarettes", price: 0, available: true, counter_only: true },
    { id: "free", shop_id: SHOP, name: "Free water", price: 0, available: true, counter_only: false },
    { id: "gone", shop_id: SHOP, name: "Samosa", price: 15, available: false, counter_only: false },
    { id: "ltea", shop_id: LIVE, name: "Tea", price: 12, available: true, counter_only: false },
    { id: "otea", shop_id: OTHER, name: "Cheap tea", price: 1, available: true, counter_only: false },
  );
  ip += 1;
});

const call = async (mod, method, url, body, params = {}, headers = {}) => {
  const init = { method, headers: { "content-type": "application/json", "x-forwarded-for": `10.0.0.${ip}`, ...headers } };
  if (body !== undefined) init.body = typeof body === "string" ? body : JSON.stringify(body);
  const res = await mod[method](new Request(`https://example.test${url}`, init), { params: Promise.resolve(params) });
  return { status: res.status, json: await res.json().catch(() => null) };
};
const place = (body) => call(orders, "POST", "/api/orders", body);
const getOrder = (id, c) => call(status, "GET", `/api/orders/${id}?c=${encodeURIComponent(c)}`, undefined, { orderId: id });
const pay = (id, code) => call(testPay, "POST", `/api/orders/${id}/test-pay`, { code }, { orderId: id });
const rate = (id, body) => call(feedback, "POST", `/api/orders/${id}/feedback`, body, { orderId: id });

// ---------- Price and cart tampering ----------
test("customer cannot set their own price or total", async () => {
  const r = await place({ shopId: SHOP, amount: 1, lines: [{ itemId: "tea", qty: 3, price: 1, amount: 1 }] });
  assert.equal(r.status, 200);
  assert.equal(r.json.amount, 36);
  assert.equal(db.orders[0].amount, 36);
});

test("negative, zero, fractional, huge or text quantities are rejected", async () => {
  for (const qty of [-1, 0, 1.5, 21, 1e9, "abc", null]) {
    const r = await place({ shopId: SHOP, lines: [{ itemId: "tea", qty }] });
    assert.equal(r.status, 400, `qty ${qty}`);
  }
  assert.equal(db.orders.length, 0);
});

test("too many cart lines are rejected", async () => {
  const lines = Array.from({ length: 31 }, () => ({ itemId: "tea", qty: 1 }));
  assert.equal((await place({ shopId: SHOP, lines })).status, 400);
});

test("cigarettes, ₹0 items and out-of-stock items cannot be ordered online", async () => {
  const r = await place({ shopId: SHOP, lines: [{ itemId: "cig", qty: 1 }, { itemId: "free", qty: 5 }, { itemId: "gone", qty: 1 }] });
  assert.ok(r.status === 400 || r.status === 409);
  assert.equal(db.orders.length, 0);
});

test("an item from another shop (₹1 tea) cannot be added to this shop's order", async () => {
  const r = await place({ shopId: SHOP, lines: [{ itemId: "otea", qty: 10 }] });
  assert.equal(r.status, 400);
});

test("fake customisation notes are stripped", async () => {
  const r = await place({ shopId: SHOP, lines: [{ itemId: "tea", qty: 1, notes: ["<img src=x onerror=alert(1)>", "Less sugar", "FREE"] }] });
  assert.equal(r.status, 200);
  assert.deepEqual(db.orders[0].items[0].notes, ["Less sugar"]);
});

test("bad shop ids and junk bodies are rejected", async () => {
  assert.equal((await place({ shopId: "' or 1=1 --", lines: [{ itemId: "tea", qty: 1 }] })).status, 400);
  assert.equal((await place({ shopId: "dddddddd-0000-4000-8000-000000000009", lines: [{ itemId: "tea", qty: 1 }] })).status, 404);
  assert.equal((await call(orders, "POST", "/api/orders", "not json")).status, 400);
});

test("paused shop takes no QR orders", async () => {
  db.shops[0].accepting_orders = false;
  assert.equal((await place({ shopId: SHOP, lines: [{ itemId: "tea", qty: 1 }] })).status, 400);
});

// ---------- Getting a token without paying ----------
test("someone else's order cannot be read or paid without its secret code", async () => {
  const { json } = await place({ shopId: SHOP, lines: [{ itemId: "tea", qty: 1 }] });
  assert.equal((await getOrder(json.orderId, "wrong-code-0000000000")).status, 404);
  assert.equal((await pay(json.orderId, "wrong-code-0000000000")).status, 404);
  assert.equal((await pay(json.orderId, json.code.slice(0, -1))).status, 404);
  assert.equal(db.orders[0].status, "awaiting_payment");
});

test("guessing random order ids finds nothing", async () => {
  await place({ shopId: SHOP, lines: [{ itemId: "tea", qty: 1 }] });
  for (let i = 0; i < 20; i++) {
    const id = crypto.randomUUID();
    assert.equal((await getOrder(id, "x".repeat(36))).status, 404);
  }
});

test("paying the same order twice does not give a second token", async () => {
  const a = (await place({ shopId: SHOP, lines: [{ itemId: "tea", qty: 1 }] })).json;
  const b = (await place({ shopId: SHOP, lines: [{ itemId: "tea", qty: 1 }] })).json;
  assert.equal((await pay(a.orderId, a.code)).json.token, 1);
  assert.equal((await pay(a.orderId, a.code)).json.token, 1);
  assert.equal((await pay(b.orderId, b.code)).json.token, 2);
});

test("free 'test payment' is refused for a shop on live payments", async () => {
  db.orders.push({ id: "eeeeeeee-0000-4000-8000-000000000001", shop_id: LIVE, status: "awaiting_payment", payment_mode: "cashfree",
    access_code: "c".repeat(36), amount: 12, items: [], day: "2026-12-13" });
  assert.equal((await pay("eeeeeeee-0000-4000-8000-000000000001", "c".repeat(36))).status, 403);
  // and an order made in test mode can't be test-paid after the shop switches to live payments
  const t = (await place({ shopId: SHOP, lines: [{ itemId: "tea", qty: 1 }] })).json;
  db.shops[0].payment_mode = "cashfree";
  assert.equal((await pay(t.orderId, t.code)).status, 403);
});

test("live shop: coming back from the payment page without paying gives no token", async () => {
  const o = (await place({ shopId: LIVE, phone: "9876543210", lines: [{ itemId: "ltea", qty: 2 }] })).json;
  assert.equal(o.mode, "cashfree");
  const r = await getOrder(o.orderId, o.code);
  assert.equal(r.json.status, "awaiting_payment");
  assert.equal(r.json.token, null);
});

test("live shop: a payment for less than the bill gives no token", async () => {
  const o = (await place({ shopId: LIVE, phone: "9876543210", lines: [{ itemId: "ltea", qty: 2 }] })).json;
  globalThis.cashfreeStatus[o.orderId] = { status: "PAID", amount: 1, ref: "x" };
  const r = await getOrder(o.orderId, o.code);
  assert.equal(r.json.token, null);
});

test("live shop: a real full payment gives exactly one token", async () => {
  const o = (await place({ shopId: LIVE, phone: "9876543210", lines: [{ itemId: "ltea", qty: 2 }] })).json;
  globalThis.cashfreeStatus[o.orderId] = { status: "PAID", amount: 24, ref: "123" };
  assert.equal((await getOrder(o.orderId, o.code)).json.token, 1);
  assert.equal((await getOrder(o.orderId, o.code)).json.token, 1);
});

test("live shop needs a real 10-digit mobile number", async () => {
  for (const phone of [undefined, "123", "0000000000", "98765432101", "abcdefghij"]) {
    assert.equal((await place({ shopId: LIVE, phone, lines: [{ itemId: "ltea", qty: 1 }] })).status, 400, `phone ${phone}`);
  }
});

// ---------- Fake payment notifications ----------
test("a forged Cashfree webhook is rejected", async () => {
  const o = (await place({ shopId: LIVE, phone: "9876543210", lines: [{ itemId: "ltea", qty: 1 }] })).json;
  const body = JSON.stringify({ type: "PAYMENT_SUCCESS_WEBHOOK", data: { order: { order_id: "NK" + o.orderId.replace(/-/g, "") } } });
  const r = await call(cfHook, "POST", "/api/cashfree/webhook", body, {}, { "x-webhook-signature": "forged", "x-webhook-timestamp": "1" });
  assert.equal(r.status, 401);
  assert.equal(db.orders.find((x) => x.id === o.orderId).status, "awaiting_payment");
});

test("a correctly signed webhook still gives no token unless Cashfree says PAID", async () => {
  const o = (await place({ shopId: LIVE, phone: "9876543210", lines: [{ itemId: "ltea", qty: 1 }] })).json;
  const body = JSON.stringify({ data: { order: { order_id: "NK" + o.orderId.replace(/-/g, "") } } });
  const h = { "x-webhook-signature": "valid-signature", "x-webhook-timestamp": "1" };
  await call(cfHook, "POST", "/api/cashfree/webhook", body, {}, h);
  assert.equal(db.orders.find((x) => x.id === o.orderId).status, "awaiting_payment");
  globalThis.cashfreeStatus[o.orderId] = { status: "PAID", amount: 12, ref: "9" };
  await call(cfHook, "POST", "/api/cashfree/webhook", body, {}, h);
  await call(cfHook, "POST", "/api/cashfree/webhook", body, {}, h); // replayed
  const paid = db.orders.find((x) => x.id === o.orderId);
  assert.equal(paid.status, "paid");
  assert.equal(paid.token, 1);
  assert.equal(db.token_counters[0].last_token, 1);
});

// ---------- Leaks ----------
test("order status never leaks the secret code or device hash", async () => {
  const o = (await place({ shopId: SHOP, lines: [{ itemId: "tea", qty: 1 }] })).json;
  await pay(o.orderId, o.code);
  const r = (await getOrder(o.orderId, o.code)).json;
  assert.equal(r.token, 1);
  const text = JSON.stringify(r);
  assert.ok(!text.includes(o.code) && !text.includes("client_hash") && !text.includes("access_code") && !text.includes("pickup_pin"));
});

test("public menu shows no secrets and no hidden items", async () => {
  const r = await call(menu, "GET", `/api/shops/${SHOP}/menu`, undefined, { shopId: SHOP });
  const text = JSON.stringify(r.json);
  assert.ok(!text.includes("Samosa"), "out-of-stock item hidden");
  assert.ok(!text.includes("access_code") && !text.includes("owner"));
});

// ---------- Feedback abuse ----------
test("feedback: only on paid orders, only with the code, only once, cleaned", async () => {
  const o = (await place({ shopId: SHOP, lines: [{ itemId: "tea", qty: 1 }] })).json;
  assert.equal((await rate(o.orderId, { code: o.code, rating: "down" })).status, 409, "unpaid");
  await pay(o.orderId, o.code);
  assert.equal((await rate(o.orderId, { code: "nope", rating: "down" })).status, 404, "wrong code");
  assert.equal((await rate(o.orderId, { code: o.code, rating: "5 stars" })).status, 400, "bad rating");
  const note = "<script>alert(1)</script>" + "x".repeat(500);
  assert.equal((await rate(o.orderId, { code: o.code, rating: "down", note })).status, 200);
  assert.equal((await rate(o.orderId, { code: o.code, rating: "up" })).status, 409, "second rating");
  const saved = db.orders[0];
  assert.equal(saved.feedback, "down");
  assert.ok(!saved.feedback_note.includes("<") && saved.feedback_note.length <= 200);
});

// ---------- Flooding ----------
test("one phone cannot flood the shop with unpaid orders, others still can order", async () => {
  for (let i = 0; i < 8; i++) assert.equal((await place({ shopId: SHOP, lines: [{ itemId: "tea", qty: 1 }] })).status, 200);
  assert.equal((await place({ shopId: SHOP, lines: [{ itemId: "tea", qty: 1 }] })).status, 429);
  ip += 1; // a different customer
  assert.equal((await place({ shopId: SHOP, lines: [{ itemId: "tea", qty: 1 }] })).status, 200);
});

// ---------- Shop hours and sold-out items ----------
test("a closed shop refuses QR orders, even if the menu page was left open", async () => {
  const now = new Date(Date.now() + 5.5 * 3600000);
  const hh = (x) => String((now.getUTCHours() + x + 24) % 24).padStart(2, "0");
  Object.assign(db.shops[0], { opens_at: `${hh(2)}:00:00`, closes_at: `${hh(3)}:00:00`, closed_days: [] });
  const r = await place({ shopId: SHOP, lines: [{ itemId: "tea", qty: 1 }] });
  assert.equal(r.status, 409);
  assert.match(r.json.error, /closed now\. It opens (today|tomorrow) at/);
  assert.equal(db.orders.length, 0);
  const m = await call(menu, "GET", `/api/shops/${SHOP}/menu`, undefined, { shopId: SHOP });
  assert.equal(m.json.hours.open, false, "menu tells the phone the shop is closed");
});

test("an item that sold out while the customer was choosing is refused, not silently dropped", async () => {
  const r = await place({ shopId: SHOP, lines: [{ itemId: "tea", qty: 1 }, { itemId: "gone", qty: 1 }] });
  assert.equal(r.status, 409);
  assert.deepEqual(r.json.soldOut, ["gone"]);
  assert.match(r.json.error, /Samosa just sold out/);
  assert.equal(db.orders.length, 0);
});

test("menu sends time-based suggestions and hides sold-out items", async () => {
  const m = await call(menu, "GET", `/api/shops/${SHOP}/menu`, undefined, { shopId: SHOP });
  assert.equal(m.status, 200);
  assert.ok(Array.isArray(m.json.suggest.ids));
  assert.ok(!m.json.items.some((i) => i.id === "gone"));
  assert.equal(m.json.hours.open, true, "no hours set: open");
});

test("every refusal from the order API carries a code the phone can translate", async () => {
  const cases = [
    await place({ shopId: SHOP, lines: "nope" }),
    await place({ shopId: SHOP, lines: [{ itemId: "cig", qty: 1 }] }),
    await place({ shopId: SHOP, lines: [{ itemId: "gone", qty: 1 }] }),
  ];
  db.shops[0].accepting_orders = false;
  cases.push(await place({ shopId: SHOP, lines: [{ itemId: "tea", qty: 1 }] }));
  for (const r of cases) assert.match(r.json.code, /^(invalid|notOrderable|soldOut|paused)$/, JSON.stringify(r.json));
  assert.deepEqual(cases.map((r) => r.json.code), ["invalid", "notOrderable", "soldOut", "paused"]);
});
