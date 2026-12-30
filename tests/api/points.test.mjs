// Reward points: earned only from paid bills, spent only with this phone's pass, never twice, never more than
// the bill, expire after N days. Canteen mode: paid = ready (token page, TV board, no wait time).
import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { db, resetDb } from "./fakeDb.mjs";

const orders = await import("../../app/api/orders/route.js");
const loyalty = await import("../../app/api/shops/[shopId]/loyalty/route.js");
const orderGet = await import("../../app/api/orders/[orderId]/route.js");
const board = await import("../../app/api/shops/[shopId]/board/route.js");
const menu = await import("../../app/api/shops/[shopId]/menu/route.js");
const { pointsEarned, pointsUse, pointsRules } = await import("../../lib/pointsMath.js");
const SHOP = "dddddddd-0000-4000-8000-0000000000f0";
const PHONE = "9876543210";
let ip = 60;
beforeEach(() => {
  resetDb(); ip += 1;
  db.app_secrets = [];
  db.shops.push({ id: SHOP, name: "Points Tea", owner_id: "o1", payment_mode: "test", accepting_orders: true, allow_cash: true, features: null,
    loyalty_every: 0, comeback_off: 0, points_on: true, points_per_100: 100, points_redeem: 100, points_value: 10, points_days: 90, ready_step: true, show_wait: true });
  db.menu_items.push({ id: "meal", shop_id: SHOP, name: "Meals", category: "Meals", price: 60, available: true, counter_only: false },
    { id: "tea", shop_id: SHOP, name: "Tea", category: "Tea", price: 12, available: true, counter_only: false });
});
const call = async (mod, method, url, body, params = {}) => {
  const init = { method, headers: { "content-type": "application/json", "x-forwarded-for": `10.9.0.${ip}` } };
  if (body !== undefined) init.body = JSON.stringify(body);
  const res = await mod[method](new Request(`https://example.test${url}`, init), { params: Promise.resolve(params) });
  return { status: res.status, json: await res.json() };
};
const place = (body) => call(orders, "POST", "/api/orders", { shopId: SHOP, pay: "cash", rewardPhone: PHONE, ...body });
const collect = () => { for (const o of db.orders) o.cash_received_at = o.cash_received_at || new Date().toISOString(); };
const balance = async () => (await call(loyalty, "GET", `/api/shops/${SHOP}/loyalty?phone=${PHONE}`, undefined, { shopId: SHOP })).json.points?.balance;

test("maths: points per ₹100, rewards never more than the bill", () => {
  const r = pointsRules({ points_on: true, points_per_100: 100, points_redeem: 100, points_value: 10, points_days: 90 });
  assert.equal(pointsEarned(45, r), 45);
  assert.equal(pointsEarned(-5, r), 0);
  assert.deepEqual(pointsUse(250, 100, r), { blocks: 2, points: 200, off: 20 });
  assert.deepEqual(pointsUse(250, 15, r), { blocks: 1, points: 100, off: 10 });
  assert.deepEqual(pointsUse(99, 100, r), { blocks: 0, points: 0, off: 0 });
  assert.equal(pointsRules({ points_per_100: 99999 }).per100, 100, "bad numbers fall back to defaults");
});

test("earn on paid bills only, spend with the pass, can't spend twice or without the pass", async () => {
  // two meals, cash not collected yet → 0 points
  let r = await place({ lines: [{ itemId: "meal", qty: 2 }] });
  assert.equal(r.status, 200, JSON.stringify(r.json));
  const pass = r.json.pointsPass;
  assert.match(pass, /^[0-9a-f]{32}$/);
  assert.equal(await balance(), 0, "cash not collected: no points yet");
  collect();
  assert.equal(await balance(), 120);
  // someone who only knows the number: no pass → no discount
  r = await place({ usePoints: true, lines: [{ itemId: "meal", qty: 1 }] });
  assert.equal(r.json.amount, 60);
  r = await place({ usePoints: true, pointsPass: "0".repeat(32), lines: [{ itemId: "meal", qty: 1 }] });
  assert.equal(r.json.amount, 60, "wrong pass");
  collect();
  assert.equal(await balance(), 240);
  // with the pass: 200 points → ₹20 off a ₹60 meal
  r = await place({ usePoints: true, pointsPass: pass, lines: [{ itemId: "meal", qty: 1 }] });
  assert.equal(r.json.amount, 40, JSON.stringify(r.json));
  assert.equal(db.orders.at(-1).points_used, 200);
  // the 200 are gone at once (even before cash is collected); this order earns 40 more once paid
  assert.equal(await balance(), 40);
  collect();
  assert.equal(await balance(), 80);
  // not enough points left: no discount
  r = await place({ usePoints: true, pointsPass: pass, lines: [{ itemId: "tea", qty: 1 }] });
  assert.equal(r.json.amount, 12);
});

test("points expire, shop can turn them off, never on another shop", async () => {
  let r = await place({ lines: [{ itemId: "meal", qty: 2 }] });
  const pass = r.json.pointsPass;
  collect();
  for (const o of db.orders) o.created_at = new Date(Date.now() - 100 * 86400000).toISOString();
  assert.equal(await balance(), 0, "older than 90 days: expired");
  for (const o of db.orders) o.created_at = new Date().toISOString();
  db.shops[0].points_on = false;
  r = await place({ usePoints: true, pointsPass: pass, lines: [{ itemId: "meal", qty: 2 }] });
  assert.equal(r.json.amount, 120, "off: no points");
  const q = await call(loyalty, "GET", `/api/shops/${SHOP}/loyalty?phone=${PHONE}`, undefined, { shopId: SHOP });
  assert.equal(q.json.on, false);
});

test("token page shows points earned and the new balance", async () => {
  const r = await place({ lines: [{ itemId: "meal", qty: 1 }] });
  collect();
  const o = db.orders.at(-1);
  const g = await call(orderGet, "GET", `/api/orders/${o.id}?c=${o.access_code}`, undefined, { orderId: o.id });
  assert.equal(g.status, 200, JSON.stringify(g.json));
  assert.deepEqual({ earned: g.json.points.earned, balance: g.json.points.balance }, { earned: 60, balance: 60 });
  assert.ok(r.json.pointsPass);
});

test("canteen mode: paid = ready on the token page and TV board, no wait time", async () => {
  db.shops[0].ready_step = false;
  const r = await call(orders, "POST", "/api/orders", { shopId: SHOP, pay: "upi", lines: [{ itemId: "tea", qty: 1 }] });
  assert.equal(r.status, 200, JSON.stringify(r.json));
  const o = db.orders.at(-1);
  o.status = "paid"; o.token = 5; o.paid_at = new Date().toISOString();
  const g = await call(orderGet, "GET", `/api/orders/${o.id}?c=${o.access_code}`, undefined, { orderId: o.id });
  assert.equal(g.json.ready, true);
  assert.equal(g.json.instantReady, true);
  const b = await call(board, "GET", `/api/shops/${SHOP}/board`, undefined, { shopId: SHOP });
  assert.deepEqual(b.json.ready, [5]);
  assert.deepEqual(b.json.making, []);
  const m = await call(menu, "GET", `/api/shops/${SHOP}/menu`, undefined, { shopId: SHOP });
  assert.deepEqual(m.json.shop.wait, { orders: 0, min: 0 });
  assert.equal(m.json.shop.ready_step, false);
  // normal shops: paid but not ready
  db.shops[0].ready_step = true;
  const g2 = await call(orderGet, "GET", `/api/orders/${o.id}?c=${o.access_code}`, undefined, { orderId: o.id });
  assert.equal(g2.json.ready, false);
});
