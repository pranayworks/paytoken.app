// While a Cashfree payment is being checked, the token page gets the real answer: not done (failed / closed /
// expired), bank still deciding, or received; "Try again" reopens the same order; the code for the counter.
import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { db, resetDb } from "./fakeDb.mjs";

const orderGet = await import("../../app/api/orders/[orderId]/route.js");
const retry = await import("../../app/api/orders/[orderId]/retry-pay/route.js");
const SHOP = "dddddddd-0000-4000-8000-0000000000aa";
const OID = "aaaaaaaa-1111-4222-8333-000000000001";
const old = () => new Date(Date.now() - 30000).toISOString();
beforeEach(() => {
  resetDb();
  globalThis.cashfreeStatus = {}; globalThis.cashfreePays = {};
  db.shops.push({ id: SHOP, name: "Pay Tea", owner_id: "o1", payment_mode: "cashfree" });
  db.orders.push({ id: OID, shop_id: SHOP, status: "awaiting_payment", payment_mode: "cashfree", access_code: "acc-1", amount: 40, items: [], created_at: old() });
  globalThis.cashfreeStatus[OID] = { status: "ACTIVE", amount: 40, ref: "" };
});
const get = async () => { const r = await orderGet.GET(new Request(`https://x.test/api/orders/${OID}?c=acc-1`), { params: Promise.resolve({ orderId: OID }) }); return { status: r.status, json: await r.json() }; };
const again = async (code = "acc-1") => { const r = await retry.POST(new Request(`https://x.test/api/orders/${OID}/retry-pay?c=${code}`, { method: "POST" }), { params: Promise.resolve({ orderId: OID }) }); return { status: r.status, json: await r.json() }; };

test("customer closed the payment: 'not done' at once, can try again on the same order", async () => {
  globalThis.cashfreePays[OID] = [{ status: "USER_DROPPED", message: "User dropped", utr: "", at: new Date().toISOString() }];
  const r = await get();
  assert.equal(r.json.status, "awaiting_payment");
  assert.deepEqual([r.json.payCheck.state, r.json.payCheck.reason, r.json.payCheck.canRetry], ["failed", "dropped", true]);
  assert.match(r.json.refCode, /^[0-9A-F]{6}$/);
  const t = await again();
  assert.equal(t.status, 200);
  assert.match(t.json.paymentSessionId, /^session_retry_/);
  assert.equal((await again("wrong")).status, 404);
});

test("bank failed it / bank still deciding (with UTR) / money received / timed out", async () => {
  globalThis.cashfreePays[OID] = [{ status: "FAILED", message: "Insufficient funds", utr: "", at: "2026-12-30T10:00:02Z" }, { status: "FAILED", message: "x", utr: "", at: "2026-12-30T10:00:01Z" }];
  let r = await get();
  assert.deepEqual([r.json.payCheck.state, r.json.payCheck.reason], ["failed", "failed"]);
  globalThis.cashfreePays[OID] = [{ status: "PENDING", message: "", utr: "436512349876", at: "2026-12-30T10:01:00Z" }];
  r = await get();
  assert.equal(r.json.payCheck.state, "pending");
  assert.equal(r.json.payCheck.utr, "436512349876");
  globalThis.cashfreeStatus[OID] = { status: "EXPIRED", amount: 40 };
  globalThis.cashfreePays[OID] = [];
  r = await get();
  assert.deepEqual([r.json.payCheck.state, r.json.payCheck.reason], ["failed", "expired"]);
  assert.equal((await again()).status, 410, "expired: order again instead");
  // paid: the token comes, no payCheck
  globalThis.cashfreeStatus[OID] = { status: "PAID", amount: 40, ref: "cf123" };
  r = await get();
  assert.equal(r.json.status, "paid");
  assert.equal(r.json.payCheck, null);
  assert.equal((await again()).status, 409, "paid orders can't be paid again");
});

test("first seconds: just 'checking' (Cashfree not asked yet)", async () => {
  db.orders[0].created_at = new Date().toISOString();
  globalThis.cashfreePays[OID] = [{ status: "FAILED", message: "", utr: "", at: "" }];
  const r = await get();
  assert.equal(r.json.payCheck.state, "none");
});
