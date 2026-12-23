// Stock: entering stock, the stock book, back on the menu when restocked, returns on cancel, low-stock alert once.
import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { db, resetDb, fakeUsers } from "./fakeDb.mjs";

process.env.SUPABASE_SERVICE_ROLE_KEY = "test-service-key-1234567890";
const route = await import("../../app/api/shops/[shopId]/stock/route.js");
const { returnStock, lowStockAlerts } = await import("../../lib/stock.js");
const { supabaseAdmin } = await import("@/lib/supabaseAdmin");
const SHOP = "eeeeeeee-0000-4000-8000-000000000005";
const CIG = "eeeeeeee-1111-4000-8000-000000000001", COKE = "eeeeeeee-1111-4000-8000-000000000002";
beforeEach(() => {
  resetDb(); db.stock_moves = [];
  fakeUsers["own-s"] = { id: "o5", email: "o5@example.com" };
  fakeUsers["wait-s"] = { id: "w5", email: "9000000005@staff.paytoken.app" };
  db.shop_members = [{ shop_id: SHOP, user_id: "w5", role: "waiter" }];
  db.shops.push({ id: SHOP, name: "Sai Pan", owner_id: "o5", features: ["stock"] });
  db.menu_items.push(
    { id: CIG, shop_id: SHOP, name: "Marlboro", category: "Cigarettes", price: 20, stock: 0, available: false, low_at: 2, low_alerted_at: "x", sort_order: 1 },
    { id: COKE, shop_id: SHOP, name: "Thums Up", category: "Cool drinks", price: 20, stock: null, available: true, low_at: 2, sort_order: 2 },
  );
});
const call = (method, body, token = "wait-s") => route[method](new Request(`https://x.test/api/shops/${SHOP}/stock`, { method, headers: { authorization: `Bearer ${token}`, ...(body ? { "content-type": "application/json" } : {}) }, body: body ? JSON.stringify(body) : undefined }), { params: Promise.resolve({ shopId: SHOP }) }).then(async (r) => ({ status: r.status, json: await r.json() }));
const cig = () => db.menu_items.find((m) => m.id === CIG);

test("staff adds 10: stock goes up, item comes back on the menu, it's in the stock book, alert re-armed", async () => {
  const r = await call("POST", { itemId: CIG, add: 10 });
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.equal(cig().stock, 10); assert.equal(cig().available, true); assert.equal(cig().low_alerted_at, null);
  assert.equal(db.stock_moves.length, 1); assert.equal(db.stock_moves[0].kind, "add"); assert.match(db.stock_moves[0].by_name, /9000000005/);
});

test("bad numbers are refused; only the owner can change settings or stop counting", async () => {
  assert.equal((await call("POST", { itemId: CIG, add: 0 })).status, 400);
  assert.equal((await call("POST", { itemId: CIG, add: "x" })).status, 400);
  assert.equal((await call("POST", { itemId: CIG, lowAt: 5 })).status, 403);
  assert.equal((await call("POST", { itemId: CIG, lowAt: 5 }, "own-s")).status, 200); assert.equal(cig().low_at, 5);
  assert.equal((await call("POST", { itemId: COKE, count: 24 }, "own-s")).status, 200);
  assert.equal(db.menu_items.find((m) => m.id === COKE).stock, 24);
  assert.equal((await call("POST", { itemId: CIG, add: 5 }, "nobody")).status, 401);
});

test("the day's book: added, sold, left; reminder until stock is entered", async () => {
  let g = await call("GET");
  assert.equal(g.json.entered, false);
  await call("POST", { itemId: CIG, add: 10 });
  const day = db.stock_moves[0].day || new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date());
  db.stock_moves.forEach((m) => (m.day = day));
  db.stock_moves.push({ shop_id: SHOP, item_id: CIG, item_name: "Marlboro", day, kind: "sale", qty: 8, after: 2, at: new Date().toISOString() });
  cig().stock = 2;
  g = await call("GET");
  const row = g.json.items.find((i) => i.id === CIG);
  assert.equal(g.json.entered, true); assert.equal(row.day.added, 10); assert.equal(row.day.sold, 8);
  assert.deepEqual(g.json.low.map((l) => l.name), ["Marlboro"]);
});

test("cancelled order puts its items back; untracked items are left alone", async () => {
  cig().stock = 3;
  await returnStock(supabaseAdmin(), { id: "o1", shop_id: SHOP, items: [{ item_id: CIG, qty: 2 }, { item_id: COKE, qty: 1 }] }, "customer cancelled");
  assert.equal(cig().stock, 5);
  assert.equal(db.menu_items.find((m) => m.id === COKE).stock, null);
  assert.equal(db.stock_moves.at(-1).kind, "return");
});

test("low stock: the owner is told once, and again only after a restock", async () => {
  Object.assign(cig(), { stock: 2, low_alerted_at: null });
  await lowStockAlerts(supabaseAdmin());
  assert.ok(cig().low_alerted_at, "marked as told");
  const before = cig().low_alerted_at;
  await lowStockAlerts(supabaseAdmin());
  assert.equal(cig().low_alerted_at, before, "not told twice");
  await call("POST", { itemId: CIG, add: 10 });
  assert.equal(cig().low_alerted_at, null, "restocked: will warn again");
});
