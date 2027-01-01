// The real Cashfree code (not the stand-in other tests use): what we send to Cashfree and how we read its answers.
// Cashfree itself is simulated with a fake fetch.
import { test, beforeEach, after } from "node:test";
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import * as cf from "../../lib/cashfree.js";

const ORDER = "aaaaaaaa-2222-4333-8444-555555555555";
const realFetch = globalThis.fetch;
let calls = [];
let answer = () => new Response("{}", { status: 200 });
beforeEach(() => {
  calls = [];
  process.env.CASHFREE_CLIENT_ID = "pt-id"; process.env.CASHFREE_CLIENT_SECRET = "pt-secret"; delete process.env.CASHFREE_ENV;
  globalThis.fetch = async (url, init = {}) => { calls.push({ url: String(url), init, body: init.body ? JSON.parse(init.body) : null }); return answer(String(url), init); };
});
after(() => { globalThis.fetch = realFetch; });
const json = (o, status = 200) => new Response(JSON.stringify(o), { status, headers: { "content-type": "application/json" } });

test("sandbox unless CASHFREE_ENV=production; Paytoken keys unless a shop's own keys are given", async () => {
  answer = () => json({ order_status: "PAID", order_amount: "30.00", cf_order_id: 123 });
  await cf.getCashfreeOrder(ORDER);
  assert.equal(calls[0].url, `https://sandbox.cashfree.com/pg/orders/NK${ORDER.replace(/-/g, "")}`);
  assert.equal(calls[0].init.headers["x-client-id"], "pt-id");
  process.env.CASHFREE_ENV = "production";
  await cf.getCashfreeOrder(ORDER, { id: "shop-id", secret: "shop-secret" });
  assert.match(calls[1].url, /^https:\/\/api\.cashfree\.com\/pg\//);
  assert.equal(calls[1].init.headers["x-client-id"], "shop-id");
  assert.equal(calls[1].init.headers["x-client-secret"], "shop-secret");
  assert.equal(cf.cashfreeEnv(), "production");
});

test("order ids go to Cashfree and back exactly", () => {
  const id = cf.toCashfreeOrderId(ORDER);
  assert.equal(id, `NK${ORDER.replace(/-/g, "")}`);
  assert.match(id, /^NK[0-9a-f]{32}$/, "only letters and digits Cashfree accepts");
  assert.equal(cf.fromCashfreeOrderId(id), ORDER);
  assert.equal(cf.fromCashfreeOrderId("NKxyz"), null);
  assert.equal(cf.fromCashfreeOrderId(null), null);
  assert.equal(cf.fromCashfreeOrderId("CT" + id.slice(2)), null, "PhonePe ids are not Cashfree ids");
});

test("create order: amount, phone, return link, split to the shop's bank, and the same id twice never charges twice", async () => {
  answer = () => json({ payment_session_id: "session_abc" });
  const r = await cf.createCashfreeOrder({ orderId: ORDER, amountRupees: 42, phone: "9876543210", returnUrl: "https://p.test/o/1", notifyUrl: "https://p.test/api/cashfree/webhook", split: { vendorId: "PT_x", percent: 100 } });
  assert.deepEqual(r, { paymentSessionId: "session_abc" });
  const { body, init } = calls[0];
  assert.equal(init.method, "POST");
  assert.equal(init.headers["x-idempotency-key"], ORDER);
  assert.equal(body.order_amount, 42);
  assert.equal(body.order_currency, "INR");
  assert.equal(body.customer_details.customer_phone, "9876543210");
  assert.equal(body.order_meta.return_url, "https://p.test/o/1");
  assert.equal(body.order_meta.notify_url, "https://p.test/api/cashfree/webhook");
  assert.deepEqual(body.order_splits, [{ vendor_id: "PT_x", percentage: 100 }]);
  await cf.createCashfreeOrder({ orderId: ORDER, amountRupees: 1, phone: "9876543210", returnUrl: "x", notifyUrl: "http://insecure" });
  assert.equal(calls[1].body.order_meta.notify_url, undefined, "only https webhooks are sent");
  assert.equal(calls[1].body.order_splits, undefined, "no split when the shop has no bank link");
});

test("create order errors say what's wrong: keys, account or Cashfree itself", async () => {
  for (const [status, message, issue] of [[401, "authentication failed", "keys"], [403, "KYC pending", "account"], [500, "oops", "cashfree"], [200, "", "cashfree"]]) {
    answer = () => json({ message }, status);
    await assert.rejects(cf.createCashfreeOrder({ orderId: ORDER, amountRupees: 1, phone: "9876543210", returnUrl: "x" }), (e) => e instanceof cf.CashfreeError && e.issue === issue, `${status} → ${issue}`);
  }
});

test("payment status: PAID with the exact amount and reference; errors throw (never treated as paid)", async () => {
  answer = () => json({ order_status: "PAID", order_amount: "30.50", cf_order_id: 9876 });
  assert.deepEqual(await cf.getCashfreeOrder(ORDER), { status: "PAID", amount: 30.5, ref: "9876" });
  answer = () => json({ order_status: "ACTIVE", order_amount: 30 });
  assert.equal((await cf.getCashfreeOrder(ORDER)).ref, "");
  answer = () => json({}, 500);
  await assert.rejects(cf.getCashfreeOrder(ORDER));
});

test("refunds: amount, refund id (no double refunds), note cut to 100 characters, status check", async () => {
  answer = () => json({ refund_status: "SUCCESS", cf_refund_id: 55 });
  const r = await cf.refundCashfreeOrder(ORDER, { amount: "15", refundId: "rf_1", note: "x".repeat(300) });
  assert.deepEqual(r, { status: "SUCCESS", ref: "55" });
  assert.equal(calls[0].body.refund_amount, 15);
  assert.equal(calls[0].body.refund_id, "rf_1");
  assert.equal(calls[0].body.refund_note.length, 100);
  assert.match(calls[0].url, /\/refunds$/);
  answer = () => json({ refund_status: "PENDING", status_description: "with bank" });
  assert.deepEqual(await cf.getCashfreeRefund(ORDER, "rf 1"), { status: "PENDING", note: "with bank" });
  assert.match(calls[1].url, /refunds\/rf%201$/, "refund id is escaped in the address");
  answer = () => json({ message: "Refund amount exceeds" }, 400);
  await assert.rejects(cf.refundCashfreeOrder(ORDER, { amount: 999, refundId: "rf_2" }), /exceeds/);
  await assert.rejects(cf.getCashfreeRefund(ORDER, "rf_2"), /exceeds/);
});

test("settlements: money sent to the bank, newest first, odd field names handled", async () => {
  answer = () => json({ data: [
    { cf_settlement_id: 1, amount_settled: "980.5", payment_amount: 1000, service_charge: 16.5, service_tax: 3, status: "settled", settlement_utr: "UTR1", transfer_time: "2026-12-26T10:00:00" },
    { settlement_id: 2, settlement_amount: 500, status: "PENDING", settled_on: "2026-12-27T10:00:00" },
  ] });
  const s = await cf.getSettlements({ id: "a", secret: "b" }, "2026-12-01", "2026-12-28");
  assert.deepEqual(s.map((x) => x.id), ["2", "1"]);
  assert.deepEqual(s[1], { id: "1", amount: 980.5, collected: 1000, charges: 19.5, status: "SETTLED", utr: "UTR1", at: "2026-12-26T10:00:00", from: null, till: null });
  assert.equal(s[0].collected, 500);
  assert.deepEqual(calls[0].body.filters, { start_date: "2026-12-01", end_date: "2026-12-28" });
  answer = () => json([]);
  assert.deepEqual(await cf.getSettlements({ id: "a", secret: "b" }, "x", "y"), []);
  answer = () => json({ message: "bad keys" }, 401);
  await assert.rejects(cf.getSettlements({ id: "a", secret: "b" }, "x", "y"), (e) => e.issue === "keys");
});

test("UPI app links: only real UPI app links kept (no web pages), fails cleanly without a default", async () => {
  answer = () => json({ data: { payload: { gpay: "tez://upi/pay?x", phonepe: "phonepe://pay?x", paytm: "https://evil.example/pay", default: "upi://pay?pa=x" } } });
  const l = await cf.upiLinks("sess");
  assert.deepEqual(Object.keys(l).sort(), ["default", "gpay", "phonepe"]);
  assert.equal(calls[0].init.headers["x-client-id"], undefined, "no keys sent: only the session is needed");
  answer = () => json({ data: { payload: { gpay: "tez://x" } } });
  await assert.rejects(cf.upiLinks("sess"), /No UPI link/);
  answer = () => json({ message: "session expired" }, 400);
  await assert.rejects(cf.upiLinks("sess"), /session expired/);
});

test("payment QR: asks for the qrcode channel, returns a PNG data URL, refuses junk", async () => {
  const png = "iVBORw0KGgo" + "A".repeat(200);
  answer = () => json({ data: { payload: { qrcode: `data:image/png;base64,${png}` } } });
  assert.equal(await cf.upiQr("sess"), `data:image/png;base64,${png}`);
  assert.equal(JSON.parse(calls.at(-1).init.body).payment_method.upi.channel, "qrcode");
  answer = () => json({ data: { payload: { qrcode: png } } }); // without the data: prefix
  assert.equal(await cf.upiQr("sess"), `data:image/png;base64,${png}`);
  answer = () => json({ data: { payload: { qrcode: "<script>alert(1)</script>".repeat(10) } } });
  await assert.rejects(cf.upiQr("sess"), /Bad QR/);
  answer = () => json({ data: { payload: {} } });
  await assert.rejects(cf.upiQr("sess"), /No QR/);
  answer = () => json({ message: "session expired" }, 400);
  await assert.rejects(cf.upiQr("sess"), /session expired/);
});

test("webhook signature: right secret passes, anything changed fails", () => {
  const body = '{"data":{"order":{"order_id":"NK1"}}}', ts = "1735380000";
  const sig = createHmac("sha256", "pt-secret").update(ts + body).digest("base64");
  assert.equal(cf.verifyCashfreeSignature(body, ts, sig), true);
  assert.equal(cf.verifyCashfreeSignature(body + " ", ts, sig), false, "body changed");
  assert.equal(cf.verifyCashfreeSignature(body, "1735380001", sig), false, "time changed");
  assert.equal(cf.verifyCashfreeSignature(body, ts, sig, "shop-secret"), false, "other account's secret");
  assert.equal(cf.verifyCashfreeSignature(body, ts, ""), false);
  assert.equal(cf.verifyCashfreeSignature(body, "", sig), false);
  assert.equal(cf.verifyCashfreeSignature(body, ts, "short"), false);
});

test("shop's own keys check: 404 means keys work; 401 wrong keys; network down → Cashfree", async () => {
  answer = () => json({ message: "order not found" }, 404);
  assert.deepEqual(await cf.checkCashfreeKeys({ id: "a", secret: "b" }), { ok: true });
  answer = () => json({ message: "authentication Failed" }, 401);
  assert.deepEqual(await cf.checkCashfreeKeys({ id: "a", secret: "b" }), { ok: false, issue: "keys", detail: "authentication Failed" });
  answer = () => json({ message: "domain not whitelisted for this merchant" }, 403);
  assert.deepEqual(await cf.checkCashfreeKeys({ id: "a", secret: "b" }), { ok: false, issue: "whitelist", detail: "domain not whitelisted for this merchant" });
  answer = () => json({ message: "merchant account is not active" }, 403);
  assert.equal((await cf.checkCashfreeKeys({ id: "a", secret: "b" })).issue, "account");
  globalThis.fetch = async () => { throw new Error("offline"); };
  assert.deepEqual(await cf.checkCashfreeKeys({ id: "a", secret: "b" }), { ok: false, issue: "cashfree" });
});

test("shop bank link (Easy Split vendor): bank or UPI details sent, errors explained", async () => {
  answer = () => json({ status: "ACTIVE" });
  const r = await cf.createVendor({ vendorId: "PT_1", name: "Ravi", email: "r@x.in", phone: "9876543210", pan: "ABCDE1234F", payout: { kind: "bank", accountNumber: "1234567890", ifsc: "HDFC0001234", holder: "Ravi" } });
  assert.deepEqual(r, { status: "ACTIVE" });
  assert.deepEqual(calls[0].body.bank, { account_number: "1234567890", account_holder: "Ravi", ifsc: "HDFC0001234" });
  assert.equal(calls[0].init.headers["x-idempotency-key"], "PT_1");
  await cf.createVendor({ vendorId: "PT_2", name: "R", email: "r@x.in", phone: "9876543210", pan: "ABCDE1234F", payout: { kind: "upi", vpa: "ravi@ybl", holder: "Ravi" } });
  assert.deepEqual(calls[1].body.upi, { vpa: "ravi@ybl", account_holder: "Ravi" });
  assert.equal(calls[1].body.bank, undefined);
  answer = () => json({ status: "VERIFIED" });
  assert.equal(await cf.getVendorStatus("PT 1"), "VERIFIED");
  assert.match(calls[2].url, /vendors\/PT%201$/);
  answer = () => json({ message: "IFSC invalid" }, 400);
  await assert.rejects(cf.createVendor({ vendorId: "PT_3", name: "R", email: "r", phone: "1", pan: "p", payout: { kind: "bank" } }), /IFSC invalid/);
  await assert.rejects(cf.getVendorStatus("PT_3"), /IFSC invalid/);
  assert.equal(cf.vendorIdFor(ORDER), "PT_aaaaaaaa2222433384445555");
});

test("Cashfree's 'POST/orders/pay is not enabled' is the harmless S2S extra, not a stopped account", () => {
  assert.equal(cf.cashfreeIssue(400, "POST/orders/pay is not enabled or approved. Please reach out to care@cashfree.com."), "s2s");
  assert.equal(cf.cashfreeIssue(403, "POST/orders/pay is not enabled"), "s2s");
  assert.equal(cf.cashfreeIssue(403, "merchant KYC pending"), "account");
});
