// Cash-at-counter orders: token straight away, cash shown as due, limits against fake orders.
import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { db, resetDb } from "./fakeDb.mjs";

process.env.SUPABASE_SERVICE_ROLE_KEY = "test-service-key-1234567890";
process.env.NEXT_PUBLIC_SITE_URL = "https://example.test";

const orders = await import("../../app/api/orders/route.js");
const status = await import("../../app/api/orders/[orderId]/route.js");
const menu = await import("../../app/api/shops/[shopId]/menu/route.js");

const SHOP = "aaaaaaaa-0000-4000-8000-000000000001";
const NOCASH = "bbbbbbbb-0000-4000-8000-000000000002";
let ip = 100;

beforeEach(() => {
  resetDb();
  db.shops.push(
    { id: SHOP, name: "Ravi Tea", area: "", payment_mode: "cashfree", accepting_orders: true, allow_cash: true, cf_vendor_id: "PT_ravi", cf_vendor_status: "ACTIVE", split_percent: 100 },
    { id: NOCASH, name: "UPI only", area: "", payment_mode: "test", accepting_orders: true, allow_cash: false },
  );
  db.menu_items.push(
    { id: "tea", shop_id: SHOP, name: "Tea", category: "Tea", price: 12, available: true, counter_only: false },
    { id: "ntea", shop_id: NOCASH, name: "Tea", category: "Tea", price: 12, available: true, counter_only: false },
  );
  ip += 1;
});

async function call(mod, method, url, body, params = {}, myIp = ip) {
  const init = { method, headers: { "content-type": "application/json", "x-forwarded-for": `10.1.0.${myIp}`, "user-agent": "test" } };
  if (body !== undefined) init.body = JSON.stringify(body);
  const res = await mod[method](new Request(`https://example.test${url}`, init), { params: Promise.resolve(params) });
  return { status: res.status, json: await res.json() };
}
const place = (body, myIp) => call(orders, "POST", "/api/orders", body, {}, myIp);
const getOrder = (id, c) => call(status, "GET", `/api/orders/${id}?c=${encodeURIComponent(c)}`, undefined, { orderId: id });

test("cash order gets a token at once, no phone or gateway needed, and shows cash due", async () => {
  const r = await place({ shopId: SHOP, pay: "cash", lines: [{ itemId: "tea", qty: 2 }] });
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.equal(r.json.mode, "cash");
  assert.equal(r.json.amount, 24);
  const row = db.orders.find((o) => o.id === r.json.orderId);
  assert.equal(row.status, "paid");
  assert.equal(row.payment_mode, "cash");
  assert.ok(row.token >= 1);
  const s = await getOrder(r.json.orderId, r.json.code);
  assert.equal(s.json.token, row.token);
  assert.equal(s.json.paymentMode, "cash");
  assert.equal(s.json.cashDue, true);
  row.cash_received_at = new Date().toISOString(); // staff tapped "Cash received"
  const s2 = await getOrder(r.json.orderId, r.json.code);
  assert.equal(s2.json.cashDue, false);
});

test("customer can't change the price of a cash order", async () => {
  const r = await place({ shopId: SHOP, pay: "cash", lines: [{ itemId: "tea", qty: 1, price: 1 }], amount: 1 });
  assert.equal(r.json.amount, 12);
});

test("shop with cash turned off refuses cash orders", async () => {
  const r = await place({ shopId: NOCASH, pay: "cash", lines: [{ itemId: "ntea", qty: 1 }] });
  assert.equal(r.status, 400);
  assert.equal(r.json.code, "noCash");
  const m = await call(menu, "GET", `/api/shops/${NOCASH}/menu`, undefined, { shopId: NOCASH });
  assert.equal(m.json.shop.allow_cash, false);
});

test("one phone can have at most 3 unpaid cash orders", async () => {
  const me = 250;
  for (let i = 0; i < 3; i++) assert.equal((await place({ shopId: SHOP, pay: "cash", lines: [{ itemId: "tea", qty: 1 }] }, me)).status, 200);
  const fourth = await place({ shopId: SHOP, pay: "cash", lines: [{ itemId: "tea", qty: 1 }] }, me);
  assert.equal(fourth.status, 429);
  assert.equal(fourth.json.code, "cashLimit");
  // another phone is not blocked
  assert.equal((await place({ shopId: SHOP, pay: "cash", lines: [{ itemId: "tea", qty: 1 }] }, 251)).status, 200);
  // once one is paid, the same phone can order again
  db.orders.find((o) => o.payment_mode === "cash" && !o.cash_received_at).cash_received_at = new Date().toISOString();
  assert.equal((await place({ shopId: SHOP, pay: "cash", lines: [{ itemId: "tea", qty: 1 }] }, me)).status, 200);
});

test("UPI choice still goes to the gateway (phone needed)", async () => {
  const r = await place({ shopId: SHOP, pay: "upi", lines: [{ itemId: "tea", qty: 1 }] });
  assert.equal(r.json.code, "phone");
});

test("closed shop refuses cash orders too", async () => {
  db.shops[0].accepting_orders = false;
  const r = await place({ shopId: SHOP, pay: "cash", lines: [{ itemId: "tea", qty: 1 }] });
  assert.notEqual(r.status, 200);
});
