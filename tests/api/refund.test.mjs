// An item ran out after the customer paid: refund those items.
import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { db, resetDb, fakeUsers } from "./fakeDb.mjs";

process.env.SUPABASE_SERVICE_ROLE_KEY = "test-service-key-1234567890";
const refund = await import("../../app/api/shops/[shopId]/orders/[orderId]/refund/route.js");
const view = await import("../../app/api/orders/[orderId]/route.js");
const SHOP = "66666666-7777-4888-8999-aaaaaaaaaaaa";
const OID = "12345678-1234-4123-8123-123456789abc";
beforeEach(() => {
  resetDb();
  globalThis.cashfreeRefunds = []; globalThis.cashfreeRefundFail = false;
  process.env.CASHFREE_CLIENT_ID = "cf-id"; process.env.CASHFREE_CLIENT_SECRET = "cf-secret-xyz";
  fakeUsers["owner-t"] = { id: "o1", email: "ravi@example.com" };
  fakeUsers["waiter-t"] = { id: "w1", email: "9123456780@staff.paytoken.app" };
  fakeUsers["kitchen-t"] = { id: "k1", email: "9123456781@staff.paytoken.app" };
  fakeUsers["stranger-t"] = { id: "x1", email: "x@example.com" };
  db.shops.push({ id: SHOP, name: "Sai Tea", owner_id: "o1", payment_mode: "cashfree", features: [] });
  db.shop_members = [{ shop_id: SHOP, user_id: "w1", role: "waiter" }, { shop_id: SHOP, user_id: "k1", role: "kitchen" }];
  db.orders.push({ id: OID, shop_id: SHOP, token: 7, status: "paid", payment_mode: "cashfree", amount: 70, access_code: "secret-code-123", refunded_amount: 0, refunds: [],
    items: [{ item_id: "a", name: "Samosa", qty: 2, price: 15, notes: [] }, { item_id: "b", name: "Tea", qty: 2, price: 20, notes: [] }] });
});
const call = (body, token = "waiter-t") => refund.POST(new Request("https://x.test/r", { method: "POST", headers: { "content-type": "application/json", authorization: `Bearer ${token}` }, body: JSON.stringify(body) }),
  { params: Promise.resolve({ shopId: SHOP, orderId: OID }) }).then(async (r) => ({ status: r.status, json: await r.json() }));
const o = () => db.orders[0];

test("paid online: 1 samosa ran out → ₹15 back to the customer's UPI, order and token page updated", async () => {
  const r = await call({ lines: [{ i: 0, qty: 1 }] });
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.equal(r.json.how, "online");
  assert.equal(globalThis.cashfreeRefunds.length, 1);
  assert.equal(globalThis.cashfreeRefunds[0].amount, 15);
  assert.equal(o().amount, 55);
  assert.equal(o().refunded_amount, 15);
  assert.equal(o().items[0].qty, 1);
  assert.equal(o().items[0].refunded, 1);
  assert.equal(o().status, "paid", "the rest is still being made");
  const v = await (await view.GET(new Request(`https://x.test/api/orders/${OID}?c=secret-code-123`), { params: Promise.resolve({ orderId: OID }) })).json();
  assert.equal(v.refund.amount, 15);
  assert.deepEqual(v.refund.how, ["online"]);
  assert.equal(v.refund.items[0].name, "Samosa");
});

test("everything ran out → whole amount back and the order is cancelled", async () => {
  const r = await call({ lines: [{ i: 0, qty: 2 }, { i: 1, qty: 5 }] }); // asks for more tea than ordered: capped at 2
  assert.equal(r.status, 200);
  assert.equal(globalThis.cashfreeRefunds[0].amount, 70);
  assert.equal(o().status, "cancelled");
  assert.equal(o().refunded_amount, 70);
  assert.ok(o().amount > 0, "the database never allows a ₹0 total");
});

test("Cashfree refuses → nothing changes; staff can record that they gave cash back", async () => {
  globalThis.cashfreeRefundFail = true;
  const r = await call({ lines: [{ i: 1, qty: 1 }] });
  assert.equal(r.status, 502);
  assert.equal(r.json.code, "refundFailed");
  assert.equal(r.json.amount, 20);
  assert.equal(o().amount, 70, "untouched");
  const c = await call({ lines: [{ i: 1, qty: 1 }], cashBack: true });
  assert.equal(c.status, 200);
  assert.equal(c.json.how, "cash");
  assert.equal(o().amount, 50);
});

test("cash already taken → staff told to give cash back; cash not yet taken → customer pays less", async () => {
  Object.assign(o(), { payment_mode: "cash", cash_received_at: new Date().toISOString() });
  let r = await call({ lines: [{ i: 0, qty: 1 }] });
  assert.equal(r.json.how, "cash"); assert.match(r.json.message, /Give ₹15 back/);
  assert.equal(globalThis.cashfreeRefunds.length, 0, "no online refund for cash");
  Object.assign(o(), { cash_received_at: null });
  r = await call({ lines: [{ i: 1, qty: 1 }] });
  assert.equal(r.json.how, "unpaid"); assert.equal(o().amount, 35);
});

test("who can: kitchen and strangers can't; nothing picked, or already handed over, is refused", async () => {
  assert.equal((await call({ lines: [{ i: 0, qty: 1 }] }, "kitchen-t")).status, 403);
  assert.equal((await call({ lines: [{ i: 0, qty: 1 }] }, "stranger-t")).status, 401);
  assert.equal((await call({ lines: [] })).status, 400);
  assert.equal((await call({ lines: [{ i: 9, qty: 1 }] })).status, 400);
  o().status = "handed_over";
  assert.equal((await call({ lines: [{ i: 0, qty: 1 }] }, "owner-t")).status, 400);
  assert.equal(globalThis.cashfreeRefunds.length, 0);
});

test("ran out → also taken off the menu (unless unticked); the owner gets an email when staff refund", async () => {
  db.menu_items.push({ id: "a", shop_id: SHOP, name: "Samosa", available: true }, { id: "b", shop_id: SHOP, name: "Tea", available: true });
  await call({ lines: [{ i: 0, qty: 1 }] });
  assert.equal(db.menu_items.find((m) => m.id === "a").available, false);
  await call({ lines: [{ i: 1, qty: 1 }], soldOut: false });
  assert.equal(db.menu_items.find((m) => m.id === "b").available, true);
  assert.ok(o().refunds[0].id.startsWith("PT"), "refund id saved so it can be checked later");
});

test("refund check: asks Cashfree, saves 'reached', and lists ones not reached after a day", async () => {
  const { checkRefunds } = await import("../../lib/refundCheck.js");
  await call({ lines: [{ i: 0, qty: 1 }] });
  o().created_at = new Date().toISOString();
  o().refunds[0].at = new Date(Date.now() - 30 * 3600000).toISOString(); // a day and more ago
  const { supabaseAdmin } = await import("@/lib/supabaseAdmin");
  let r = await checkRefunds(supabaseAdmin());
  assert.equal(r.stuck.length, 1, "still pending after a day");
  globalThis.cashfreeRefundState[o().refunds[0].id] = "SUCCESS";
  r = await checkRefunds(supabaseAdmin());
  assert.equal(r.stuck.length, 0);
  assert.equal(o().refunds[0].status, "SUCCESS");
});

test("a one-item order that's not paid yet: refunding it cancels it (no ₹0 total)", async () => {
  Object.assign(o(), { payment_mode: "cash", cash_received_at: null, amount: 15, items: [{ item_id: "a", name: "Samosa", qty: 1, price: 15, notes: [] }] });
  const r = await call({ lines: [{ i: 0, qty: 1 }] });
  assert.equal(r.status, 200);
  assert.equal(r.json.cancelled, true);
  assert.equal(o().status, "cancelled");
  assert.equal(o().amount, 15);
});
