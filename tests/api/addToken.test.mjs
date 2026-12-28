// "Add to my token": a second order from the same phone joins the open token #42.
import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { db, resetDb } from "./fakeDb.mjs";

process.env.SUPABASE_SERVICE_ROLE_KEY = "test-service-key-1234567890";
const orders = await import("../../app/api/orders/route.js");
const SHOP = "88888888-5555-4666-8777-888888888888";
const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date());
let ip = 10;
beforeEach(() => {
  resetDb(); ip += 1;
  db.shops.push({ id: SHOP, name: "Ravi Tea", owner_id: "o1", payment_mode: "test", accepting_orders: true, allow_cash: true, features: [] });
  db.menu_items.push({ id: "tea", shop_id: SHOP, name: "Tea", category: "Tea", price: 12, available: true, counter_only: false });
  db.orders.push({ id: "aaaaaaaa-0000-4000-8000-0000000000a1", shop_id: SHOP, day: today, token: 42, status: "paid", payment_mode: "test", amount: 12, items: [], access_code: "first-code" });
});
const place = async (body) => {
  const res = await orders.POST(new Request("https://x.test/api/orders", { method: "POST", headers: { "content-type": "application/json", "x-forwarded-for": `10.6.0.${ip}` }, body: JSON.stringify({ shopId: SHOP, lines: [{ itemId: "tea", qty: 1 }], pay: "upi", ...body }) }));
  return { status: res.status, json: await res.json() };
};
const row = (id) => db.orders.find((o) => o.id === id);

test("joins the open token with the right code", async () => {
  const r = await place({ addTo: { orderId: "aaaaaaaa-0000-4000-8000-0000000000a1", code: "first-code" } });
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.equal(row(r.json.orderId).parent_id, "aaaaaaaa-0000-4000-8000-0000000000a1");
});

test("wrong code, collected token, another day or another shop: a normal new order", async () => {
  for (const [patch, addTo] of [
    [{}, { orderId: "aaaaaaaa-0000-4000-8000-0000000000a1", code: "guess" }],
    [{ status: "handed_over" }, { orderId: "aaaaaaaa-0000-4000-8000-0000000000a1", code: "first-code" }],
    [{ day: "2020-01-01" }, { orderId: "aaaaaaaa-0000-4000-8000-0000000000a1", code: "first-code" }],
    [{ shop_id: "other" }, { orderId: "aaaaaaaa-0000-4000-8000-0000000000a1", code: "first-code" }],
    [{ table_no: 3 }, { orderId: "aaaaaaaa-0000-4000-8000-0000000000a1", code: "first-code" }],
    [{}, { orderId: "not-a-uuid", code: "first-code" }],
  ]) {
    Object.assign(row("aaaaaaaa-0000-4000-8000-0000000000a1"), { status: "paid", day: today, shop_id: SHOP, table_no: null }, patch);
    const r = await place({ addTo });
    assert.equal(r.status, 200, JSON.stringify(r.json));
    assert.equal(row(r.json.orderId).parent_id, undefined, JSON.stringify(patch));
  }
});
