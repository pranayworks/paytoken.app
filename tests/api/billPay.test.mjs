// Paying the table bill from the table QR: only a payment the server confirmed closes the bill.
import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { db, resetDb, fakeRpc } from "./fakeDb.mjs";

process.env.SUPABASE_SERVICE_ROLE_KEY = "test-service-key-1234567890";
const orders = await import("../../app/api/orders/route.js");
const orderGet = await import("../../app/api/orders/[orderId]/route.js");
const payBill = await import("../../app/api/orders/[orderId]/pay-bill/route.js");

const SHOP = "33333333-4444-4555-8666-777777777777";
let ip = 40;
// Same rules as the database functions (025): confirm adds up paid payments and closes the bill when covered.
fakeRpc.table_freeze_bill = ({ p_session }) => { const s = db.table_sessions.find((x) => x.id === p_session); if (s.status === "open") Object.assign(s, { status: "billed", bill_no: s.bill_no || 1 }); return { data: {}, error: null }; };
fakeRpc.table_pay_confirm = ({ p_payment, p_ref }) => {
  const p = db.table_payments.find((x) => x.id === p_payment);
  if (p.status !== "paid") Object.assign(p, { status: "paid", payment_ref: p_ref });
  const s = db.table_sessions.find((x) => x.id === p.session_id);
  const total = db.orders.filter((o) => o.session_id === s.id && ["paid", "handed_over"].includes(o.status)).reduce((n, o) => n + o.amount, 0);
  const paid = db.table_payments.filter((x) => x.session_id === s.id && x.status === "paid").reduce((n, x) => n + x.amount, 0);
  if (["open", "billed"].includes(s.status) && paid >= total) Object.assign(s, { status: "paid", paid_online: true, pay_method: "upi" });
  return { data: { ok: true, status: s.status, due: Math.max(0, total - paid) }, error: null };
};
beforeEach(() => {
  resetDb();
  ip += 1;
  db.shops.push({ id: SHOP, name: "Ravi Hotel", owner_id: "o1", accepting_orders: true, payment_mode: "test", suspended: false, allow_cash: true,
    features: ["tables"], table_count: 6, opens_at: null, closes_at: null, closed_days: [] });
  db.menu_items.push({ id: "dosa", shop_id: SHOP, name: "Dosa", category: "Tiffin", price: 60, available: true, counter_only: false });
});
const place = () => orders.POST(new Request("https://x.test/api/orders", {
  method: "POST", headers: { "content-type": "application/json", "x-forwarded-for": `10.7.0.${ip}` },
  body: JSON.stringify({ shopId: SHOP, table: 3, lines: [{ itemId: "dosa", qty: 2 }] }),
})).then(async (r) => ({ status: r.status, json: await r.json() }));
const pay = (orderId, body) => payBill.POST(new Request(`https://x.test/api/orders/${orderId}/pay-bill`, {
  method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body),
}), { params: Promise.resolve({ orderId }) }).then(async (r) => ({ status: r.status, json: await r.json() }));
const view = (orderId, c) => orderGet.GET(new Request(`https://x.test/api/orders/${orderId}?c=${c}`), { params: Promise.resolve({ orderId }) }).then((r) => r.json());

test("guests pay the whole table bill from the table QR; the table turns paid only after the payment is confirmed", async () => {
  const a = await place(); const b = await place();
  assert.equal(a.status, 200, JSON.stringify(a.json));
  let v = await view(a.json.orderId, a.json.code);
  assert.equal(v.tableBill.due, 240);
  assert.equal(v.tableBill.canPayOnline, true);

  const start = await pay(a.json.orderId, { code: a.json.code });
  assert.equal(start.status, 200, JSON.stringify(start.json));
  assert.equal(start.json.amount, 240, "the whole table, both orders");
  const sess = db.table_sessions[0];
  assert.equal(sess.status, "billed", "bill is numbered and frozen while paying");

  // Starting a payment is NOT paying: the table stays unpaid, new orders wait, a second payment is refused.
  v = await view(a.json.orderId, a.json.code);
  assert.equal(v.tableBill.status, "billed");
  assert.equal(v.tableBill.paying, false, "test payments aren't 'pending at the bank'");
  // Live shops: while the payment is at the bank, no new orders and no second payment.
  db.table_payments[0].mode = "cashfree";
  const more = await place();
  assert.equal(more.status, 409);
  assert.equal(more.json.code, "billPaying");
  assert.equal((await pay(b.json.orderId, { code: b.json.code })).json.code, "billPaying");
  db.table_payments[0].mode = "test";

  assert.equal((await pay(a.json.orderId, { code: a.json.code, testPay: start.json.paymentId })).status, 200);
  assert.equal(sess.status, "paid");
  assert.equal(sess.paid_online, true);
  v = await view(b.json.orderId, b.json.code);
  assert.equal(v.tableBill.status, "paid", "every phone at the table sees it paid");
  assert.equal(v.tableBill.paidOnlineDone, true);
  assert.equal((await pay(a.json.orderId, { code: a.json.code })).json.code, "tablePaid", "can't pay twice");
});

test("no fakes: wrong code, another table's payment, or a live shop's 'test pay' are all refused", async () => {
  const a = await place();
  assert.equal((await pay(a.json.orderId, { code: "wrong" })).status, 404);
  const start = await pay(a.json.orderId, { code: a.json.code });
  db.table_payments.push({ id: "99999999-9999-4999-8999-999999999999", shop_id: SHOP, session_id: "other", amount: 1, mode: "test", status: "awaiting" });
  assert.equal((await pay(a.json.orderId, { code: a.json.code, testPay: "99999999-9999-4999-8999-999999999999" })).status, 404);
  db.shops[0].payment_mode = "cashfree"; // shop went live: test payments stop working
  assert.equal((await pay(a.json.orderId, { code: a.json.code, testPay: start.json.paymentId })).status, 403);
  assert.equal(db.table_sessions[0].status, "billed", "still unpaid");
});

test("counter orders (not at a table) can't use bill payment", async () => {
  const r = await orders.POST(new Request("https://x.test/api/orders", {
    method: "POST", headers: { "content-type": "application/json", "x-forwarded-for": `10.6.0.${ip}` },
    body: JSON.stringify({ shopId: SHOP, pay: "cash", lines: [{ itemId: "dosa", qty: 1 }] }),
  })).then(async (x) => ({ status: x.status, json: await x.json() }));
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.equal((await pay(r.json.orderId, { code: r.json.code })).json.code, "notTable");
});

test("split bill: each friend pays only their own items, nobody pays the same items twice, the last one closes the table", async () => {
  const a = await place(); // friend A: ₹120
  const b = await place(); // friend B: ₹120
  const mineA = [{ id: a.json.orderId, code: a.json.code }];
  // quote first: nothing started
  let q = await pay(a.json.orderId, { code: a.json.code, quote: true, share: "mine", mine: mineA });
  assert.equal(q.json.amount, 120);
  assert.equal(db.table_payments.length, 0);
  // A pays only A's items
  let s = await pay(a.json.orderId, { code: a.json.code, share: "mine", mine: mineA });
  assert.equal(s.status, 200, JSON.stringify(s.json));
  assert.equal(s.json.amount, 120);
  await pay(a.json.orderId, { code: a.json.code, testPay: s.json.paymentId });
  assert.notEqual(db.table_sessions[0].status, "paid", "B hasn't paid yet");
  // A can't pay their items again
  q = await pay(a.json.orderId, { code: a.json.code, quote: true, share: "mine", mine: mineA });
  assert.equal(q.json.code, "minePaid");
  // someone can't claim B's order without B's secret code
  q = await pay(a.json.orderId, { code: a.json.code, quote: true, share: "mine", mine: [{ id: b.json.orderId, code: "wrong" }] });
  assert.equal(q.json.code, "noMine");
  // B pays B's part: the table is now fully paid
  s = await pay(b.json.orderId, { code: b.json.code, share: "mine", mine: [{ id: b.json.orderId, code: b.json.code }] });
  assert.equal(s.json.amount, 120);
  await pay(b.json.orderId, { code: b.json.code, testPay: s.json.paymentId });
  assert.equal(db.table_sessions[0].status, "paid");
});

test("split equally: the bill divided by the number of people, rounded up, never more than what's left", async () => {
  await place(); await place(); const c = await place(); // ₹360
  let q = await pay(c.json.orderId, { code: c.json.code, quote: true, share: "equal", people: 4 });
  assert.equal(q.json.amount, 90);
  q = await pay(c.json.orderId, { code: c.json.code, quote: true, share: "equal", people: 7 });
  assert.equal(q.json.amount, 52, "360 / 7 = 51.4 → 52");
  q = await pay(c.json.orderId, { code: c.json.code, quote: true, share: "equal", people: 1 });
  assert.equal(q.json.code, "people");
  // three people pay ₹120 each → the table closes
  for (let i = 0; i < 3; i++) {
    const s = await pay(c.json.orderId, { code: c.json.code, share: "equal", people: 3 });
    assert.equal(s.json.amount, 120);
    await pay(c.json.orderId, { code: c.json.code, testPay: s.json.paymentId });
  }
  assert.equal(db.table_sessions[0].status, "paid");
});
