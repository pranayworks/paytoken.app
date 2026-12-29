// New extras: Swiggy/Zomato orders, tips, comeback offer, wait time, feedback rescue, leaderboard, money check.
import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { db, resetDb, fakeUsers } from "./fakeDb.mjs";

process.env.SUPABASE_SERVICE_ROLE_KEY = "test-service-key-1234567890";
process.env.NEXT_PUBLIC_SITE_URL = "https://example.test";
const orders = await import("../../app/api/orders/route.js");
const counter = await import("../../app/api/shops/[shopId]/counter-order/route.js");
const loyalty = await import("../../app/api/shops/[shopId]/loyalty/route.js");
const menu = await import("../../app/api/shops/[shopId]/menu/route.js");
const feedback = await import("../../app/api/orders/[orderId]/feedback/route.js");
const board = await import("../../app/api/shops/[shopId]/leaderboard/route.js");
const { moneyCheck } = await import("../../lib/moneyCheck.js");

const SHOP = "dddddddd-0000-4000-8000-0000000000e1";
let ip = 30;
beforeEach(() => {
  resetDb(); ip += 1;
  db.app_secrets = [];
  fakeUsers["own-t"] = { id: "o1", email: "o@example.com" };
  fakeUsers["wait-t"] = { id: "w1", email: "9123456780@staff.paytoken.app" };
  db.shop_members.push({ shop_id: SHOP, user_id: "w1", role: "waiter", name: "Ravi" });
  db.shops.push({ id: SHOP, name: "Sai Tea", owner_id: "o1", payment_mode: "test", accepting_orders: true, allow_cash: true, features: null,
    loyalty_every: 0, loyalty_cap: 0, tips_on: true, comeback_off: 5, comeback_days: 14, delivery_on: true, show_wait: true });
  db.menu_items.push({ id: "tea", shop_id: SHOP, name: "Tea", category: "Tea", price: 12, available: true, counter_only: false },
    { id: "sam", shop_id: SHOP, name: "Samosa", category: "Snacks", price: 20, available: true, counter_only: false });
});
const call = async (mod, method, url, body, params = {}, token = "") => {
  const headers = { "content-type": "application/json", "x-forwarded-for": `10.8.0.${ip}` };
  if (token) headers.authorization = `Bearer ${token}`;
  const init = { method, headers };
  if (body !== undefined) init.body = JSON.stringify(body);
  const res = await mod[method](new Request(`https://example.test${url}`, init), { params: Promise.resolve(params) });
  return { status: res.status, json: await res.json() };
};
const place = (body) => call(orders, "POST", "/api/orders", { shopId: SHOP, ...body });
const addDelivery = (body, token = "wait-t") => call(counter, "POST", `/api/shops/${SHOP}/counter-order`, body, { shopId: SHOP }, token);

test("Swiggy order: staff add it with the app's order number → paid, token, on the kitchen screen", async () => {
  const r = await addDelivery({ pay: "swiggy", platformRef: " 1234-abc ", lines: [{ itemId: "tea", qty: 2 }] });
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.equal(r.json.mode, "swiggy");
  assert.ok(r.json.token >= 1);
  const o = db.orders.find((x) => x.id === r.json.orderId);
  assert.equal(o.status, "paid");
  assert.equal(o.payment_mode, "swiggy");
  assert.equal(o.platform_ref, "1234-abc");
  assert.equal(o.amount, 24);
});

test("Swiggy/Zomato: order number needed, same number twice refused, customers can't do it", async () => {
  assert.equal((await addDelivery({ pay: "zomato", platformRef: "1", lines: [{ itemId: "tea", qty: 1 }] })).json.code, "ref");
  assert.equal((await addDelivery({ pay: "zomato", platformRef: "Z777", lines: [{ itemId: "tea", qty: 1 }] })).status, 200);
  const dup = await addDelivery({ pay: "zomato", platformRef: "Z777", lines: [{ itemId: "tea", qty: 1 }] });
  assert.equal(dup.status, 409);
  assert.equal(dup.json.code, "duplicate");
  assert.equal((await addDelivery({ pay: "zomato", platformRef: "Z888", lines: [{ itemId: "tea", qty: 1 }] }, "")).status, 401);
  assert.equal((await place({ pay: "swiggy", lines: [{ itemId: "tea", qty: 1 }] })).json.mode === "swiggy", false, "the customer menu never makes a Swiggy order");
});

test("tips: ₹5/10/20 added on top when the shop has tips on; other amounts and tips-off are ignored", async () => {
  let r = await place({ pay: "cash", tip: 10, lines: [{ itemId: "tea", qty: 1 }] });
  assert.equal(r.json.amount, 22);
  assert.equal(db.orders.at(-1).tip, 10);
  r = await place({ pay: "cash", tip: 7, lines: [{ itemId: "tea", qty: 1 }] });
  assert.equal(r.json.amount, 12);
  db.shops[0].tips_on = false;
  r = await place({ pay: "cash", tip: 20, lines: [{ itemId: "tea", qty: 1 }] });
  assert.equal(r.json.amount, 12);
});

test("comeback offer: ₹5 off for a regular away 14+ days; not for new or recent customers", async () => {
  const phone = "9876543210";
  // first visit: no comeback (they're new)
  let r = await place({ pay: "cash", rewardPhone: phone, lines: [{ itemId: "sam", qty: 1 }] });
  assert.equal(r.json.amount, 20, JSON.stringify(r.json));
  assert.ok(db.orders.at(-1).loyalty_key, "phone kept only as a one-way code");
  assert.notEqual(db.orders.at(-1).loyalty_key, phone);
  db.orders.at(-1).cash_received_at = new Date().toISOString();
  // came again today: nothing
  assert.equal((await place({ pay: "cash", rewardPhone: phone, lines: [{ itemId: "sam", qty: 1 }] })).json.amount, 20);
  // all visits 20 days ago → comeback
  for (const o of db.orders) o.created_at = new Date(Date.now() - 20 * 86400000).toISOString();
  const q = await call(loyalty, "GET", `/api/shops/${SHOP}/loyalty?phone=${phone}`, undefined, { shopId: SHOP });
  assert.equal(q.json.on, true);
  assert.equal(q.json.comeback, 5);
  r = await place({ pay: "cash", rewardPhone: phone, lines: [{ itemId: "sam", qty: 1 }] });
  assert.equal(r.json.amount, 15);
  assert.equal(r.json.discount, 5);
  // off: nothing
  db.shops[0].comeback_off = 0;
  for (const o of db.orders) o.created_at = new Date(Date.now() - 30 * 86400000).toISOString();
  assert.equal((await place({ pay: "cash", rewardPhone: phone, lines: [{ itemId: "sam", qty: 1 }] })).json.amount, 20);
});

test("menu shows the wait: no wait when empty, minutes when orders are being made; switch hides it", async () => {
  let m = await call(menu, "GET", `/api/shops/${SHOP}/menu`, undefined, { shopId: SHOP });
  assert.deepEqual(m.json.shop.wait, { orders: 0, min: 0 });
  for (let i = 0; i < 3; i++) await place({ pay: "cash", lines: [{ itemId: "tea", qty: 1 }] }); // one phone: max 3 unpaid cash
  m = await call(menu, "GET", `/api/shops/${SHOP}/menu`, undefined, { shopId: SHOP });
  assert.equal(m.json.shop.wait.orders, 3);
  assert.ok(m.json.shop.wait.min >= 3, JSON.stringify(m.json.shop.wait));
  db.shops[0].show_wait = false;
  m = await call(menu, "GET", `/api/shops/${SHOP}/menu`, undefined, { shopId: SHOP });
  assert.equal(m.json.shop.wait, undefined);
  assert.equal(m.json.shop.delivery_on, undefined, "staff-only switch not in the public menu");
});

test("feedback rescue: a 👎 is saved privately with its note", async () => {
  const r = await place({ pay: "cash", lines: [{ itemId: "tea", qty: 1 }] });
  const o = db.orders.find((x) => x.id === r.json.orderId);
  const f = await call(feedback, "POST", `/api/orders/${o.id}/feedback`, { code: r.json.code, rating: "down", note: "Tea was cold" }, { orderId: o.id });
  assert.equal(f.status, 200, JSON.stringify(f.json));
  assert.equal(o.feedback, "down");
  assert.equal(o.feedback_note, "Tea was cold");
});

test("leaderboard: today's served count and tips per person, for any staff; names only, no sales", async () => {
  for (let i = 0; i < 3; i++) await place({ pay: "cash", tip: i === 0 ? 20 : 0, lines: [{ itemId: "tea", qty: 1 }] });
  db.orders[0].handed_by = "w1"; db.orders[1].ready_by = "w1"; db.orders[2].handed_by = "o1";
  const b = await call(board, "GET", `/api/shops/${SHOP}/leaderboard`, undefined, { shopId: SHOP }, "wait-t");
  assert.equal(b.status, 200);
  assert.deepEqual(b.json.rows[0], { name: "Ravi", served: 2, tips: 20 });
  assert.equal(b.json.rows[1].served, 1);
  assert.equal(JSON.stringify(b.json).includes("amount"), false);
  assert.equal((await call(board, "GET", `/api/shops/${SHOP}/leaderboard`, undefined, { shopId: SHOP }, "")).status, 401);
});

test("money check: matches, on the way, not sent yet, and a difference", () => {
  const s = (o) => ({ collected: 500, charges: 9.44, amount: 490.56, status: "SUCCESS", utr: "UTR1", from: "2026-12-28T00:00:00+05:30", till: "2026-12-28T23:59:59+05:30", ...o });
  assert.equal(moneyCheck("2026-12-28", 500, [s()]).status, "ok");
  assert.equal(moneyCheck("2026-12-28", 500, [s()]).fee, 9.44);
  assert.equal(moneyCheck("2026-12-28", 500, [s({ status: "PENDING" })]).status, "onWay");
  assert.equal(moneyCheck("2026-12-28", 500, []).status, "pending");
  const d = moneyCheck("2026-12-28", 480, [s()]);
  assert.equal(d.status, "diff");
  assert.equal(d.diff, 20);
  assert.equal(moneyCheck("2026-12-28", 0, []).status, "none");
  assert.equal(moneyCheck("2026-12-28", 500, [s({ from: "2026-12-26T00:00:00+05:30", till: "2026-12-26T23:59:59+05:30" })]).status, "pending", "another day's batch doesn't count");
});
