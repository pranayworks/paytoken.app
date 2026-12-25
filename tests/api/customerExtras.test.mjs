// Customer extras: names on cups, rewards, cancel within a minute, "money cut" finder, Now serving board, ready alerts.
import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { db, resetDb, fakeUsers } from "./fakeDb.mjs";

process.env.SUPABASE_SERVICE_ROLE_KEY = "test-service-key-1234567890";
process.env.NEXT_PUBLIC_SITE_URL = "https://example.test";
const orders = await import("../../app/api/orders/route.js");
const status = await import("../../app/api/orders/[orderId]/route.js");
const cancel = await import("../../app/api/orders/[orderId]/cancel/route.js");
const testPay = await import("../../app/api/orders/[orderId]/test-pay/route.js");
const loyalty = await import("../../app/api/shops/[shopId]/loyalty/route.js");
const find = await import("../../app/api/shops/[shopId]/orders/find/route.js");
const board = await import("../../app/api/shops/[shopId]/board/route.js");
const pushSave = await import("../../app/api/orders/[orderId]/push/route.js");
const { cleanSub } = await import("../../lib/push.js");

const SHOP = "cccccccc-0000-4000-8000-000000000003";
let ip = 50;
beforeEach(() => {
  resetDb(); ip += 1;
  globalThis.cashfreeRefunds = []; globalThis.cashfreeRefundFail = false;
  process.env.CASHFREE_CLIENT_ID = "cf-id"; process.env.CASHFREE_CLIENT_SECRET = "cf-secret-xyz";
  db.app_secrets = [];
  fakeUsers["own-t"] = { id: "o9", email: "o@example.com" };
  db.shops.push({ id: SHOP, name: "Sai Tea", owner_id: "o9", payment_mode: "test", accepting_orders: true, allow_cash: true, features: ["options"], loyalty_every: 3, loyalty_cap: 0 });
  db.menu_items.push(
    { id: "tea", shop_id: SHOP, name: "Tea", category: "Tea", price: 12, available: true, counter_only: false },
    { id: "sam", shop_id: SHOP, name: "Samosa", category: "Snacks", price: 15, available: true, counter_only: false },
  );
});
const call = async (mod, method, url, body, params = {}, headers = {}) => {
  const init = { method, headers: { "content-type": "application/json", "x-forwarded-for": `10.7.0.${ip}`, ...headers } };
  if (body !== undefined) init.body = JSON.stringify(body);
  const res = await mod[method](new Request(`https://example.test${url}`, init), { params: Promise.resolve(params) });
  return { status: res.status, json: await res.json() };
};
const place = (body) => call(orders, "POST", "/api/orders", { shopId: SHOP, ...body });
const pay = (o) => call(testPay, "POST", `/api/orders/${o.orderId}/test-pay`, { code: o.code }, { orderId: o.orderId });

test("name on each cup: kept per line, cleaned, and two names make two lines", async () => {
  const r = await place({ pay: "cash", lines: [{ itemId: "tea", qty: 1, who: "Ravi <b>" }, { itemId: "tea", qty: 1, who: "Sita" }, { itemId: "tea", qty: 1 }] });
  assert.equal(r.status, 200, JSON.stringify(r.json));
  const o = db.orders[0];
  assert.equal(o.items.length, 3);
  assert.deepEqual(o.items.map((i) => i.who || ""), ["Ravi b", "Sita", ""]);
  assert.equal((await place({ pay: "cash", lines: [{ itemId: "tea", qty: 1, who: 5 }] })).status, 400, "name must be text");
});

test("rewards: every 3rd order from the same phone gets the cheapest item free; the number is never stored", async () => {
  const phone = "9876500001";
  for (let n = 1; n <= 2; n++) {
    const r = await place({ pay: "upi", rewardPhone: phone, lines: [{ itemId: "tea", qty: 1 }, { itemId: "sam", qty: 1 }] });
    assert.equal(r.status, 200); await pay(r.json);
    assert.equal(db.orders.at(-1).discount, 0);
  }
  const p = await call(loyalty, "GET", `/api/shops/${SHOP}/loyalty?phone=${phone}`, undefined, { shopId: SHOP });
  assert.equal(p.json.freeNow, true); assert.equal(p.json.count, 2);
  const r3 = await place({ pay: "upi", rewardPhone: phone, lines: [{ itemId: "tea", qty: 1 }, { itemId: "sam", qty: 1 }] });
  const third = db.orders.at(-1);
  assert.equal(third.discount, 12, "cheapest item (tea) free");
  assert.equal(third.amount, 15);
  assert.equal(third.loyalty_key.length, 64);
  // The number is kept only in notify_phone (for the "ready" WhatsApp, wiped after a day); rewards use the one-way code.
  assert.ok(!JSON.stringify(db.orders.map(({ notify_phone, ...o }) => o)).includes(phone), "no other copy of the number");
  assert.equal(third.notify_phone, phone);
  await pay(r3.json);
  // A different phone starts from zero; unpaid cash orders don't count.
  const other = await call(loyalty, "GET", `/api/shops/${SHOP}/loyalty?phone=9876500002`, undefined, { shopId: SHOP });
  assert.equal(other.json.count, 0);
});

test("rewards: a free single tea gives a token straight away with nothing to pay", async () => {
  const phone = "9876500003";
  for (let n = 1; n <= 2; n++) { const r = await place({ pay: "upi", rewardPhone: phone, lines: [{ itemId: "tea", qty: 1 }] }); await pay(r.json); }
  const r = await place({ pay: "upi", rewardPhone: phone, lines: [{ itemId: "tea", qty: 1 }] });
  assert.equal(r.status, 200, JSON.stringify(r.json));
  const o = db.orders.at(-1);
  assert.equal(o.amount, 0); assert.equal(o.discount, 12); assert.equal(o.status, "paid"); assert.ok(o.token); assert.ok(o.cash_received_at);
});

test("cancel within a minute: online gets a full refund; after a minute or once ready it's refused", async () => {
  db.shops[0].payment_mode = "cashfree";
  db.orders.push({ id: "11111111-2222-4333-8444-555555555555", shop_id: SHOP, token: 4, status: "paid", payment_mode: "cashfree", amount: 27, access_code: "code-1", paid_at: new Date().toISOString(), items: [{ name: "Tea", qty: 1, price: 12 }, { name: "Samosa", qty: 1, price: 15 }], refunds: [], refunded_amount: 0 });
  const o = db.orders[0];
  const view = await call(status, "GET", `/api/orders/${o.id}?c=code-1`, undefined, { orderId: o.id });
  assert.ok(view.json.cancelUntil, "cancel shown"); assert.equal(view.json.refCode, "111111");
  assert.equal((await call(cancel, "POST", "/x", { code: "wrong" }, { orderId: o.id })).status, 404);
  const r = await call(cancel, "POST", "/x", { code: "code-1" }, { orderId: o.id });
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.equal(o.status, "cancelled"); assert.equal(globalThis.cashfreeRefunds[0].amount, 27);
  Object.assign(o, { status: "paid", paid_at: new Date(Date.now() - 120000).toISOString() });
  assert.equal((await call(cancel, "POST", "/x", { code: "code-1" }, { orderId: o.id })).status, 409, "too late");
  Object.assign(o, { paid_at: new Date().toISOString(), ready_at: new Date().toISOString() });
  assert.equal((await call(cancel, "POST", "/x", { code: "code-1" }, { orderId: o.id })).status, 409, "already ready");
  Object.assign(o, { ready_at: null, payment_mode: "cash", cash_received_at: new Date().toISOString() });
  assert.equal((await call(cancel, "POST", "/x", { code: "code-1" }, { orderId: o.id })).status, 409, "cash already paid: ask the counter");
});

test("money cut but no token: staff find by the code or the amount; strangers can't", async () => {
  const day = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date());
  db.orders.push({ id: "abcdef12-2222-4333-8444-555555555555", shop_id: SHOP, day, token: 9, status: "paid", payment_mode: "test", amount: 27, created_at: new Date().toISOString(), paid_at: new Date().toISOString() });
  const auth = { authorization: "Bearer own-t" };
  let r = await call(find, "GET", `/api/shops/${SHOP}/orders/find?q=abcdef`, undefined, { shopId: SHOP }, auth);
  assert.equal(r.json.results[0].token, 9);
  r = await call(find, "GET", `/api/shops/${SHOP}/orders/find?q=27`, undefined, { shopId: SHOP }, auth);
  assert.equal(r.json.results.length, 1);
  r = await call(find, "GET", `/api/shops/${SHOP}/orders/find?q=27`, undefined, { shopId: SHOP });
  assert.equal(r.status, 401);
});

test("Now serving board: only token numbers, ready ones first; table orders left out", async () => {
  const day = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date());
  db.orders.push(
    { id: "a1", shop_id: SHOP, day, token: 1, status: "paid", ready_at: new Date().toISOString(), amount: 12 },
    { id: "a2", shop_id: SHOP, day, token: 2, status: "paid", ready_at: null, amount: 12 },
    { id: "a3", shop_id: SHOP, day, token: 3, status: "handed_over", ready_at: new Date().toISOString(), amount: 12 },
    { id: "a4", shop_id: SHOP, day, token: 4, status: "paid", table_no: 2, amount: 12 },
  );
  const r = await call(board, "GET", `/api/shops/${SHOP}/board`, undefined, { shopId: SHOP });
  assert.deepEqual(r.json.ready, [1]); assert.deepEqual(r.json.making, [2]);
  assert.ok(!JSON.stringify(r.json).includes("amount"));
});

test("ready alerts: only real push addresses are saved, and only with the order's code", async () => {
  assert.equal(cleanSub({ endpoint: "https://evil.example/x", keys: { p256dh: "a", auth: "b" } }), null);
  const sub = { endpoint: "https://fcm.googleapis.com/fcm/send/abc", keys: { p256dh: "pk", auth: "au" } };
  assert.ok(cleanSub(sub));
  db.orders.push({ id: "22222222-2222-4333-8444-555555555555", shop_id: SHOP, status: "paid", access_code: "c2" });
  assert.equal((await call(pushSave, "POST", "/x", { code: "bad", sub }, { orderId: "22222222-2222-4333-8444-555555555555" })).status, 404);
  assert.equal((await call(pushSave, "POST", "/x", { code: "c2", sub }, { orderId: "22222222-2222-4333-8444-555555555555" })).status, 200);
  assert.equal(db.orders[0].push_sub.endpoint, sub.endpoint);
});

test("alerts allowed at Pay: the order keeps the phone's push address; junk addresses are ignored", async () => {
  const sub = { endpoint: "https://fcm.googleapis.com/fcm/send/xyz", keys: { p256dh: "pk", auth: "au" } };
  const r = await place({ pay: "cash", pushSub: sub, lines: [{ itemId: "tea", qty: 1 }] });
  assert.equal(r.status, 200);
  assert.equal(db.orders[0].push_sub.endpoint, sub.endpoint);
  const r2 = await place({ pay: "cash", pushSub: { endpoint: "https://evil.example/x", keys: {} }, lines: [{ itemId: "tea", qty: 1 }] });
  assert.equal(r2.status, 200);
  assert.equal(db.orders.find((o) => o.id === r2.json.orderId).push_sub, undefined);
});

test("ready: push if allowed, otherwise WhatsApp to the number they typed; never sent twice", async () => {
  process.env.WHATSAPP_TOKEN = "t"; process.env.WHATSAPP_PHONE_NUMBER_ID = "p";
  const sent = []; const realFetch = globalThis.fetch;
  globalThis.fetch = async (url, init) => { if (String(url).includes("graph.facebook.com")) { sent.push(JSON.parse(init.body)); return Response.json({ messages: [{ id: "m" }] }); } return realFetch(url, init); };
  try {
    const { readyAlert } = await import("../../lib/push.js");
    const { supabaseAdmin } = await import("@/lib/supabaseAdmin");
    db.orders.push({ id: "33333333-2222-4333-8444-555555555555", shop_id: SHOP, token: 12, status: "paid", notify_phone: "9876543210", push_sub: null, ready_sent: null });
    db.shops[0].name = "Sai Tea";
    assert.equal(await readyAlert(supabaseAdmin(), "33333333-2222-4333-8444-555555555555"), "whatsapp");
    assert.equal(sent.length, 1); assert.equal(sent[0].to, "919876543210"); assert.equal(sent[0].template.name, "order_ready");
    assert.equal(await readyAlert(supabaseAdmin(), "33333333-2222-4333-8444-555555555555"), "whatsapp");
    assert.equal(sent.length, 1, "not twice");
  } finally { globalThis.fetch = realFetch; delete process.env.WHATSAPP_TOKEN; delete process.env.WHATSAPP_PHONE_NUMBER_ID; }
});
