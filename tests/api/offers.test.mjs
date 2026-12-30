// Offers & festivals: each kind's maths, schedules in India time, best offer wins, the server decides the price,
// owner-only editing, double points, combine or not with other rewards.
import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { db, resetDb, fakeUsers } from "./fakeDb.mjs";

const L = await import("../../lib/offers.js");
const orders = await import("../../app/api/orders/route.js");
const api = await import("../../app/api/shops/[shopId]/offers/route.js");
const menu = await import("../../app/api/shops/[shopId]/menu/route.js");
const SHOP = "dddddddd-0000-4000-8000-0000000000b7";
const lines = [{ item_id: "tea", qty: 3, price: 12 }, { item_id: "sam", qty: 2, price: 20 }]; // ₹76
const future = new Date(Date.now() + 86400000).toISOString();
let ip = 90;
beforeEach(() => {
  resetDb(); ip += 1; db.app_secrets = [];
  fakeUsers["own-o"] = { id: "o7", email: "o@x.com" };
  fakeUsers["staff-o"] = { id: "w7", email: "9123456781@staff.paytoken.app" };
  db.shop_members.push({ shop_id: SHOP, user_id: "w7", role: "waiter", name: "Raju" });
  db.shops.push({ id: SHOP, name: "Offer Tea", owner_id: "o7", payment_mode: "test", accepting_orders: true, allow_cash: true, features: null, loyalty_every: 0, comeback_off: 0 });
  db.menu_items.push({ id: "tea", shop_id: SHOP, name: "Tea", category: "Tea", price: 12, available: true, counter_only: false },
    { id: "sam", shop_id: SHOP, name: "Samosa", category: "Snacks", price: 20, available: true, counter_only: false });
});
const call = async (mod, method, url, body, params = {}, token = "") => {
  const headers = { "content-type": "application/json", "x-forwarded-for": `10.7.0.${ip}` };
  if (token) headers.authorization = `Bearer ${token}`;
  const init = { method, headers }; if (body !== undefined) init.body = JSON.stringify(body);
  const res = await mod[method](new Request(`https://example.test${url}`, init), { params: Promise.resolve(params) });
  return { status: res.status, json: await res.json() };
};

test("maths for every kind", () => {
  assert.equal(L.offerDiscount({ kind: "pct", value: 10 }, lines), 7); // 10% of 76
  assert.equal(L.offerDiscount({ kind: "pct", value: 50, item_ids: ["sam"] }, lines), 20);
  assert.equal(L.offerDiscount({ kind: "pct", value: 50, max_off: 15 }, lines), 15);
  assert.equal(L.offerDiscount({ kind: "flat", value: 20, min_bill: 100 }, lines), 0, "bill too small");
  assert.equal(L.offerDiscount({ kind: "flat", value: 10, min_bill: 50 }, lines), 10);
  assert.equal(L.offerDiscount({ kind: "price", value: 10, item_ids: ["tea"] }, lines), 6); // 3 teas ₹12→₹10
  assert.equal(L.offerDiscount({ kind: "bxgy", buy: 2, get: 1, item_ids: ["tea"] }, lines), 12); // 3 teas: 1 free
  assert.equal(L.offerDiscount({ kind: "bxgy", buy: 2, get: 1, item_ids: [] }, lines), 12, "any item: samosas 2 → none free");
  assert.equal(L.offerDiscount({ kind: "combo", value: 25, item_ids: ["tea", "sam"] }, lines), 14); // 2 combos × (32-25)
  assert.equal(L.offerDiscount({ kind: "combo", value: 25, item_ids: ["tea", "x"] }, lines), 0, "combo needs all items");
  assert.equal(L.offerDiscount({ kind: "flat", value: 500, min_bill: 0 }, lines), 76, "never more than the bill");
});

test("schedules: dates, daily hours (India time, across midnight), weekdays; best offer wins", () => {
  const at = (iso) => new Date(iso);
  const base = { kind: "flat", value: 5, ends_at: "2027-01-02T00:00:00Z" };
  assert.equal(L.offerLive({ ...base, starts_at: "2027-01-01T00:00:00Z" }, at("2026-12-31T12:00:00Z")), false, "not started");
  assert.equal(L.offerLive(base, at("2027-01-03T00:00:00Z")), false, "ended");
  assert.equal(L.offerLive({ ...base, active: false }, at("2027-01-01T00:00:00Z")), false);
  const hh = { ...base, daily_from: "16:00", daily_to: "18:00" };
  assert.equal(L.offerLive(hh, at("2027-01-01T11:00:00Z")), true, "4:30 PM IST");
  assert.equal(L.offerLive(hh, at("2027-01-01T13:00:00Z")), false, "6:30 PM IST");
  const night = { ...base, daily_from: "22:00", daily_to: "02:00" };
  assert.equal(L.offerLive(night, at("2027-01-01T18:00:00Z")), true, "11:30 PM IST");
  assert.equal(L.offerLive(night, at("2027-01-01T08:00:00Z")), false, "1:30 PM IST");
  assert.equal(L.offerLive({ ...base, days: [5] }, at("2027-01-01T06:00:00Z")), true, "1 Jan 2027 is a Friday");
  assert.equal(L.offerLive({ ...base, days: [0, 6] }, at("2027-01-01T06:00:00Z")), false);
  const b = L.bestOffer([{ ...base, id: "a", kind: "pct", value: 10 }, { ...base, id: "b", kind: "flat", value: 10 }, { ...base, kind: "points2" }], lines, at("2027-01-01T06:00:00Z"));
  assert.equal(b.offer.id, "b"); assert.equal(b.off, 10); assert.equal(b.doublePoints, true);
  assert.equal(L.upcomingFestivals("2027-01-10", 10)[0].key, "sankranti");
  assert.equal(L.upcomingFestivals("2027-01-10", 10)[0].inDays, 5);
});

test("owner saves offers (checked); staff can't; menu shows only live / soon offers", async () => {
  const save = (offer, token = "own-o") => call(api, "POST", `/api/shops/${SHOP}/offers`, { action: "save", offer }, { shopId: SHOP }, token);
  assert.equal((await save({ name: "New Year", kind: "pct", value: 10, ends_at: future }, "staff-o")).status, 403);
  assert.equal((await save({ name: "X", kind: "pct", value: 95, ends_at: future })).status, 400, "max 90%");
  assert.equal((await save({ name: "Combo", kind: "combo", value: 25, item_ids: ["tea"], ends_at: future })).status, 400, "combo needs 2 items");
  assert.equal((await save({ name: "Fake", kind: "price", value: 1, item_ids: ["not-mine"], ends_at: future })).status, 400, "items must be on the menu");
  assert.equal((await save({ name: "Flat", kind: "flat", value: 50, min_bill: 30, ends_at: future })).status, 400, "bill must be more than ₹ off");
  assert.equal((await save({ name: "No end", kind: "pct", value: 10 })).status, 400);
  let r = await save({ name: "New Year offer", kind: "pct", value: 10, ends_at: future, theme: "newyear", note: "Happy 2027!" });
  assert.equal(r.status, 200, JSON.stringify(r.json));
  await save({ name: "Later", kind: "flat", value: 5, min_bill: 50, starts_at: new Date(Date.now() + 5 * 86400000).toISOString(), ends_at: new Date(Date.now() + 6 * 86400000).toISOString() });
  const g = await call(api, "GET", `/api/shops/${SHOP}/offers`, undefined, { shopId: SHOP }, "own-o");
  assert.equal(g.json.offers.length, 2);
  const m = await call(menu, "GET", `/api/shops/${SHOP}/menu`, undefined, { shopId: SHOP });
  assert.deepEqual(m.json.offers.map((o) => o.name), ["New Year offer"], "the one in 5 days isn't shown yet");
  assert.equal(m.json.offers[0].theme, "newyear");
  // toggle off → gone from the menu
  await call(api, "POST", `/api/shops/${SHOP}/offers`, { action: "toggle", id: r.json.id, active: false }, { shopId: SHOP }, "own-o");
  assert.equal((await call(menu, "GET", `/api/shops/${SHOP}/menu`, undefined, { shopId: SHOP })).json.offers.length, 0);
});

test("the server sets the price: best offer applied, saved on the order; phone can't fake it", async () => {
  db.shop_offers = [{ id: "o1", shop_id: SHOP, name: "Samosa day", kind: "price", value: 15, item_ids: ["sam"], active: true, stack: false, ends_at: future, days: [] }];
  const r = await call(orders, "POST", "/api/orders", { shopId: SHOP, pay: "cash", discount: 999, offer: { off: 999 }, lines: [{ itemId: "sam", qty: 2 }, { itemId: "tea", qty: 1 }] });
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.equal(r.json.amount, 42); // 2×15 + 12
  assert.deepEqual(r.json.offer, { name: "Samosa day", off: 10 });
  const o = db.orders.at(-1);
  assert.equal(o.offer_name, "Samosa day"); assert.equal(o.offer_off, 10); assert.equal(o.discount, 10);
  // ended → full price
  db.shop_offers[0].ends_at = new Date(Date.now() - 1000).toISOString();
  assert.equal((await call(orders, "POST", "/api/orders", { shopId: SHOP, pay: "cash", lines: [{ itemId: "sam", qty: 2 }] })).json.amount, 40);
});

test("combine with comeback only when the owner allows it; double points day", async () => {
  db.shops[0].comeback_off = 5; db.shops[0].comeback_days = 14;
  db.shops[0].points_on = true; db.shops[0].points_per_100 = 100; db.shops[0].points_redeem = 100; db.shops[0].points_value = 10; db.shops[0].points_days = 90;
  const phone = "9876500011";
  // a regular, last seen 20 days ago → comeback ₹5
  db.orders.push({ id: "past", shop_id: SHOP, status: "paid", payment_mode: "upi", amount: 20, created_at: new Date(Date.now() - 20 * 86400000).toISOString(), loyalty_key: null });
  const first = await call(orders, "POST", "/api/orders", { shopId: SHOP, pay: "cash", rewardPhone: phone, lines: [{ itemId: "tea", qty: 1 }] });
  const key = db.orders.at(-1).loyalty_key;
  for (const o of db.orders) { if (o.loyalty_key === key || o.id === "past") { o.loyalty_key = key; o.created_at = new Date(Date.now() - 20 * 86400000).toISOString(); o.cash_received_at = o.created_at; } }
  assert.ok(first.json.pointsPass);
  db.shop_offers = [{ id: "o2", shop_id: SHOP, name: "₹4 off", kind: "flat", value: 4, min_bill: 10, active: true, stack: false, ends_at: future, days: [] }];
  let r = await call(orders, "POST", "/api/orders", { shopId: SHOP, pay: "cash", rewardPhone: phone, lines: [{ itemId: "sam", qty: 1 }] });
  assert.equal(r.json.amount, 15, "comeback ₹5 beats the ₹4 offer (no combine)");
  for (const o of db.orders) o.created_at = new Date(Date.now() - 20 * 86400000).toISOString();
  db.shop_offers[0].stack = true;
  r = await call(orders, "POST", "/api/orders", { shopId: SHOP, pay: "cash", rewardPhone: phone, lines: [{ itemId: "sam", qty: 1 }] });
  assert.equal(r.json.amount, 11, "combine: ₹5 + ₹4");
  db.shop_offers = [{ id: "o3", shop_id: SHOP, name: "Double points", kind: "points2", active: true, ends_at: future, days: [] }];
  r = await call(orders, "POST", "/api/orders", { shopId: SHOP, pay: "cash", rewardPhone: phone, lines: [{ itemId: "sam", qty: 1 }] });
  assert.equal(db.orders.at(-1).points_bonus > 0, true, "extra points saved on the order");
});
