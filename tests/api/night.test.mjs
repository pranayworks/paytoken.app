// Night prices: off by default, hours across midnight, ₹ or %, chosen categories only; the order charges the same.
import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { db, resetDb } from "./fakeDb.mjs";
const { nightPrice, nightOn, cleanNight } = await import("../../lib/nightPrice.js");
process.env.SUPABASE_SERVICE_ROLE_KEY = "test-service-key-1234567890";
const orders = await import("../../app/api/orders/route.js");
const at = (hhmm) => new Date(`2026-12-24T${hhmm}:00+05:30`);
const tea = { price: 12, category: "Tea" }, cig = { price: 20, category: "Cigarettes" };

test("off unless turned on; works across midnight; ₹ and %; only chosen categories", () => {
  assert.equal(nightPrice(tea, null, at("01:00")), 12);
  assert.equal(nightPrice(tea, { on: false, from: "00:00", to: "05:00", mode: "rs", value: 5 }, at("01:00")), 12);
  const rs = { on: true, from: "23:00", to: "05:00", mode: "rs", value: 5, cats: [] };
  assert.equal(nightPrice(tea, rs, at("23:30")), 17);
  assert.equal(nightPrice(tea, rs, at("04:59")), 17);
  assert.equal(nightPrice(tea, rs, at("05:00")), 12);
  assert.equal(nightPrice(tea, rs, at("14:00")), 12);
  assert.equal(nightPrice(tea, { ...rs, mode: "pct", value: 10 }, at("01:00")), 13);
  const some = { ...rs, cats: ["cigarettes"] };
  assert.equal(nightPrice(cig, some, at("01:00")), 25); assert.equal(nightPrice(tea, some, at("01:00")), 12);
  assert.equal(cleanNight({ on: true, from: "01:00", to: "01:00", mode: "rs", value: 5 }), null, "start = end refused");
  assert.equal(cleanNight({ on: true, from: "00:00", to: "05:00", mode: "rs", value: 900 }), null, "too much refused");
  assert.equal(nightOn(rs, at("02:00")), true);
});

test("the order is charged the night price (server decides, not the phone)", async () => {
  resetDb();
  const SHOP = "ffffffff-0000-4000-8000-000000000006";
  db.shops.push({ id: SHOP, name: "Night Tea", owner_id: "o6", payment_mode: "test", accepting_orders: true, allow_cash: true, features: [], night_price: { on: true, from: "00:00", to: "23:59", mode: "rs", value: 5, cats: [] } });
  db.menu_items.push({ id: "tea", shop_id: SHOP, name: "Tea", category: "Tea", price: 12, available: true, counter_only: false });
  const r = await orders.POST(new Request("https://x.test/api/orders", { method: "POST", headers: { "content-type": "application/json", "x-forwarded-for": "10.6.6.6" }, body: JSON.stringify({ shopId: SHOP, pay: "cash", lines: [{ itemId: "tea", qty: 2 }] }) }));
  assert.equal(r.status, 200);
  assert.equal(db.orders[0].amount, 34);
});
