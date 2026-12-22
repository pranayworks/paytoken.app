// GPS guard: with it on, QR orders work only from phones at the shop. Later / on-the-way orders may come from
// outside only when paid online first. Shops without it are unchanged.
import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { db, resetDb } from "./fakeDb.mjs";
import { distanceM, parsePoint, atShop } from "../../lib/geo.js";

process.env.SUPABASE_SERVICE_ROLE_KEY = "test-service-key-1234567890";
const orders = await import("../../app/api/orders/route.js");
const menu = await import("../../app/api/shops/[shopId]/menu/route.js");
const SHOP = "55555555-6666-4777-8888-999999999999";
const SPOT = { lat: 17.4401, lng: 78.3489 };
// a point `m` metres north of the shop
const north = (m, acc = 15) => ({ lat: SPOT.lat + m / 111320, lng: SPOT.lng, acc });
let ip = 0;
beforeEach(() => {
  resetDb(); ip += 1;
  db.shops.push({ id: SHOP, name: "Sai Tea", owner_id: "o1", accepting_orders: true, payment_mode: "test", suspended: false, allow_cash: true,
    features: ["schedule"], opens_at: null, closes_at: null, closed_days: [], geo_guard: true, geo_lat: SPOT.lat, geo_lng: SPOT.lng, geo_radius_m: 100 });
  db.menu_items.push({ id: "tea", shop_id: SHOP, name: "Tea", category: "Tea", price: 15, available: true, counter_only: false });
});
const order = (extra) => orders.POST(new Request("https://x.test/api/orders", { method: "POST", headers: { "content-type": "application/json", "x-forwarded-for": `10.9.0.${ip}` },
  body: JSON.stringify({ shopId: SHOP, lines: [{ itemId: "tea", qty: 1 }], ...extra }) })).then(async (r) => ({ status: r.status, json: await r.json() }));

test("distance maths and Google Maps links", () => {
  assert.ok(Math.abs(distanceM(SPOT, north(100)) - 100) < 1);
  assert.deepEqual(parsePoint("17.4401, 78.3489"), SPOT);
  assert.deepEqual(parsePoint("https://www.google.com/maps/place/Sai+Tea/@17.4401,78.3489,18z/data=!3m1"), SPOT);
  assert.deepEqual(parsePoint("https://maps.google.com/?q=17.4401,78.3489"), SPOT);
  assert.deepEqual(parsePoint("https://www.google.com/maps/place/X/data=!4m6!3d17.4401!4d78.3489"), SPOT);
  assert.equal(parsePoint("hello"), null);
  assert.equal(atShop({ geo_lat: SPOT.lat, geo_lng: SPOT.lng, geo_radius_m: 100 }, north(500, 400)).why, "rough");
});

test("location check is removed: even a shop that had it on takes orders from anywhere, and never asks for location", async () => {
  // db.shops[0] has the guard on with a spot set (old setting)
  assert.equal((await order({ pay: "cash" })).status, 200, "no location sent");
  assert.equal((await order({ pay: "cash", location: north(1000) })).status, 200, "1 km away");
  const m = await (await menu.GET(new Request(`https://x.test/api/shops/${SHOP}/menu`), { params: Promise.resolve({ shopId: SHOP }) })).json();
  assert.equal(m.shop.geoGuard, false, "customer page won't ask for location");
  assert.ok(!("geo_lat" in m.shop) && !("geo_lng" in m.shop), "coordinates stay private");
});
