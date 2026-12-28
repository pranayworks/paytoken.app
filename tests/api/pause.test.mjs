// Quick switches: pause QR orders, or cash only for now (owner or manager).
import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { db, resetDb, fakeUsers } from "./fakeDb.mjs";

process.env.SUPABASE_SERVICE_ROLE_KEY = "test-service-key-1234567890";
const pause = await import("../../app/api/shops/[shopId]/pause/route.js");
const orders = await import("../../app/api/orders/route.js");
const menu = await import("../../app/api/shops/[shopId]/menu/route.js");
const SHOP = "99999999-5555-4666-8777-888888888888";
let ip = 30;
beforeEach(() => {
  resetDb(); ip += 1;
  fakeUsers["owner-token"] = { id: "o1" }; fakeUsers["mgr-token"] = { id: "m1" }; fakeUsers["cash-token"] = { id: "c1" };
  db.shops.push({ id: SHOP, name: "Ravi Tea", owner_id: "o1", payment_mode: "test", accepting_orders: true, allow_cash: false, upi_paused: false, features: [] });
  db.shop_members.push({ shop_id: SHOP, user_id: "m1", role: "manager" }, { shop_id: SHOP, user_id: "c1", role: "cashier" });
  db.menu_items.push({ id: "tea", shop_id: SHOP, name: "Tea", category: "Tea", price: 12, available: true, counter_only: false });
});
const sw = async (token, body) => { const r = await pause.POST(new Request(`https://x.test/api/shops/${SHOP}/pause`, { method: "POST", headers: { "content-type": "application/json", authorization: `Bearer ${token}` }, body: JSON.stringify(body) }), { params: Promise.resolve({ shopId: SHOP }) }); return { status: r.status, json: await r.json() }; };
const place = async (pay) => { const r = await orders.POST(new Request("https://x.test/api/orders", { method: "POST", headers: { "content-type": "application/json", "x-forwarded-for": `10.5.0.${ip}` }, body: JSON.stringify({ shopId: SHOP, lines: [{ itemId: "tea", qty: 1 }], pay }) })); return { status: r.status, json: await r.json() }; };

test("owner and manager can switch; cashier can't", async () => {
  assert.equal((await sw("cash-token", { qr: false })).status, 403);
  assert.equal((await sw("mgr-token", { qr: false })).status, 200);
  assert.equal(db.shops[0].accepting_orders, false);
  assert.equal((await sw("owner-token", { qr: true })).status, 200);
  assert.equal(db.shops[0].accepting_orders, true);
  assert.equal((await sw("owner-token", {})).status, 400);
});

test("QR paused: customers can't order by QR", async () => {
  await sw("owner-token", { qr: false });
  const r = await place("upi");
  assert.equal(r.json.code, "paused");
});

test("cash only: UPI refused, cash allowed even if the shop normally doesn't take cash; menu says pay at counter", async () => {
  await sw("owner-token", { upi: false });
  assert.equal(db.shops[0].upi_paused, true);
  assert.equal((await place("upi")).json.code, "payDown");
  const c = await place("cash");
  assert.equal(c.status, 200, JSON.stringify(c.json));
  const m = await menu.GET(new Request(`https://x.test/api/shops/${SHOP}/menu`), { params: Promise.resolve({ shopId: SHOP }) });
  const j = await m.json();
  assert.equal(j.shop.online_pay_down, true);
  assert.equal(j.shop.allow_cash, true);
  await sw("owner-token", { upi: true });
  ip += 1;
  assert.equal((await place("upi")).status, 200, "UPI back on");
});
