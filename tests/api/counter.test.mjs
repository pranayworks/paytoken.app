// Counter clean-up: no-shows, auto-close, no-show block, "Make now" list, settlements card data.
import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { db, resetDb, fakeUsers } from "./fakeDb.mjs";

process.env.SUPABASE_SERVICE_ROLE_KEY = "test-service-key-1234567890";
const { counterSweep } = await import("../../lib/counterSweep.js");
const { makeList } = await import("../../lib/makeList.js");
const orders = await import("../../app/api/orders/route.js");
const noShow = await import("../../app/api/shops/[shopId]/orders/[orderId]/no-show/route.js");
const settle = await import("../../app/api/shops/[shopId]/settlements/route.js");
const { supabaseAdmin } = await import("@/lib/supabaseAdmin");

const SHOP = "dddddddd-0000-4000-8000-000000000004";
const ago = (m) => new Date(Date.now() - m * 60000).toISOString();
const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date());
beforeEach(() => {
  resetDb();
  fakeUsers["own-c"] = { id: "o4", email: "o4@example.com" };
  db.shops.push({ id: SHOP, name: "Sai Tea", owner_id: "o4", payment_mode: "cashfree", accepting_orders: true, allow_cash: true, features: [], opens_at: null, closes_at: null });
  db.menu_items.push({ id: "tea", shop_id: SHOP, name: "Tea", category: "Tea", price: 12, available: true, counter_only: false });
});
const add = (o) => db.orders.push({ shop_id: SHOP, day: today, status: "paid", amount: 12, items: [], ...o });

test("sweep: unpaid cash after 30 min → no-show; paid tokens after 2 h → closed; fresh ones and tables left alone", async () => {
  add({ id: "c-old", token: 1, payment_mode: "cash", cash_received_at: null, paid_at: ago(40) });
  add({ id: "c-new", token: 2, payment_mode: "cash", cash_received_at: null, paid_at: ago(10) });
  add({ id: "u-old", token: 3, payment_mode: "cashfree", paid_at: ago(150) });
  add({ id: "u-new", token: 4, payment_mode: "cashfree", paid_at: ago(60) });
  add({ id: "later", token: 5, payment_mode: "cash", cash_received_at: null, paid_at: ago(40), pickup_at: new Date(Date.now() + 30 * 60000).toISOString() });
  add({ id: "table", token: 6, payment_mode: "table", paid_at: ago(200), table_no: 2 });
  const r = await counterSweep(supabaseAdmin());
  const st = (id) => db.orders.find((o) => o.id === id);
  assert.equal(st("c-old").status, "cancelled"); assert.equal(st("c-old").no_show, true);
  assert.equal(st("c-new").status, "paid");
  assert.equal(st("u-old").status, "handed_over"); assert.equal(st("u-old").auto_closed, true);
  assert.equal(st("u-new").status, "paid");
  assert.equal(st("later").status, "paid", "order for later: the 30 minutes count from its pickup time");
  assert.equal(st("table").status, "paid");
  assert.equal(r.noShow, 1); assert.equal(r.closed, 1);
});

test("staff 'Didn't come' cancels an unpaid cash order; two no-shows in a week block cash orders from that phone", async () => {
  add({ id: "11111111-1111-4111-8111-111111111111", token: 1, payment_mode: "cash", cash_received_at: null, paid_at: ago(5), client_hash: "x" });
  const call = (id, token = "own-c") => noShow.POST(new Request("https://x.test/r", { method: "POST", headers: { authorization: `Bearer ${token}` } }), { params: Promise.resolve({ shopId: SHOP, orderId: id }) });
  assert.equal((await call("11111111-1111-4111-8111-111111111111", "nobody")).status, 401);
  assert.equal((await call("11111111-1111-4111-8111-111111111111")).status, 200);
  assert.equal(db.orders[0].no_show, true);
  // Block: place two cash orders, mark both no-show, then a third cash order is refused.
  const place = () => orders.POST(new Request("https://x.test/api/orders", { method: "POST", headers: { "content-type": "application/json", "x-forwarded-for": "10.9.9.9" }, body: JSON.stringify({ shopId: SHOP, pay: "cash", lines: [{ itemId: "tea", qty: 1 }] }) })).then(async (r) => ({ status: r.status, json: await r.json() }));
  for (let i = 0; i < 2; i++) { const r = await place(); assert.equal(r.status, 200); const o = db.orders.find((x) => x.id === r.json.orderId); o.no_show = true; o.status = "cancelled"; o.created_at = new Date().toISOString(); }
  const r3 = await place();
  assert.equal(r3.status, 429); assert.equal(r3.json.code, "noShowBlock");
});

test("Make now: adds up everything still to make, with the choices", () => {
  const rows = makeList([
    { items: [{ name: "Tea", qty: 2, notes: ["Less sugar"] }, { name: "Samosa", qty: 1 }] },
    { items: [{ name: "Tea", qty: 1 }, { name: "Coffee", qty: 1 }] },
    { items: [{ name: "Tea", qty: 1, notes: ["Less sugar"] }] },
  ]);
  assert.equal(rows[0].name, "Tea"); assert.equal(rows[0].qty, 4); assert.equal(rows[0].notes.get("Less sugar"), 3);
});

test("money to bank: today's UPI total and Cashfree's transfers; staff can't see it", async () => {
  db.shop_gateways = [{ shop_id: SHOP, client_id: "id", secret_box: "x", status: "ok" }];
  add({ id: "p1", token: 1, payment_mode: "cashfree", amount: 40, paid_at: ago(5) });
  globalThis.cashfreeSettlements = [{ id: "s1", amount: 1200, status: "SUCCESS", utr: "UTR1", at: ago(600) }];
  const call = (t) => settle.GET(new Request("https://x.test/r", { headers: { authorization: `Bearer ${t}` } }), { params: Promise.resolve({ shopId: SHOP }) }).then(async (r) => ({ status: r.status, json: await r.json() }));
  fakeUsers["staff-c"] = { id: "w4", email: "w@staff.paytoken.app" };
  db.shop_members = [{ shop_id: SHOP, user_id: "w4", role: "waiter" }];
  assert.equal((await call("staff-c")).status, 403);
  const r = await call("own-c");
  assert.equal(r.json.online, 40);
});

test("money check: one Cashfree account for 2 shops of the same owner adds both shops together", async () => {
  const { indiaToday } = await import("../../lib/format.js");
  const SHOP2 = "aaaaaaaa-1111-4222-8333-444444444444";
  db.shops.push({ ...db.shops.find((s) => s.id === SHOP), id: SHOP2, name: "Branch Two" });
  const { lockSecret } = await import("../../lib/secretBox.js");
  const box = lockSecret("cfsk_ma_prod_secret_value_123");
  db.shop_gateways = [{ shop_id: SHOP, client_id: "same-id", secret_enc: box, status: "ok" }, { shop_id: SHOP2, client_id: "same-id", secret_enc: box, status: "ok" }];
  const t = new Date(`${indiaToday()}T12:00:00Z`); t.setUTCDate(t.getUTCDate() - 1);
  const y = t.toISOString().slice(0, 10);
  db.orders.push({ id: "y1", shop_id: SHOP, day: y, payment_mode: "cashfree", status: "paid", amount: 60, token: 5 });
  db.orders.push({ id: "y2", shop_id: SHOP2, day: y, payment_mode: "cashfree", status: "handed_over", amount: 40, token: 6 });
  globalThis.cashfreeSettlements = [{ id: "s9", collected: 100, charges: 2, amount: 98, status: "SUCCESS", utr: "UTR9", from: `${y}T00:30:00+05:30`, till: `${y}T23:59:00+05:30`, at: new Date().toISOString() }];
  const r = await settle.GET(new Request("https://x.test/r", { headers: { authorization: "Bearer own-c" } }), { params: Promise.resolve({ shopId: SHOP }) }).then((x) => x.json());
  assert.ok(r.check, JSON.stringify(r));
  assert.equal(r.check.collected, 100, JSON.stringify(r.check));
  assert.equal(r.check.status, "ok");
  assert.deepEqual(r.check.shared, ["Branch Two"]);
});
