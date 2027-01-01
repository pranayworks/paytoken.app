// Staff "Take order": order on the staff phone for a customer who can't scan; payment QR or cash.
import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { db, resetDb, fakeUsers } from "./fakeDb.mjs";

process.env.SUPABASE_SERVICE_ROLE_KEY = "test-service-key-1234567890";
process.env.NEXT_PUBLIC_SITE_URL = "https://paytoken.test";
process.env.PLATFORM_ADMIN_IDS = "";
const counter = await import("../../app/api/shops/[shopId]/counter-order/route.js");

const SHOP = "33333333-2222-4333-8444-555555555555";
beforeEach(() => {
  resetDb();
  globalThis.cashfreeCreated.length = 0;
  globalThis.upiQrFail = false;
  globalThis.upiQrSessions = [];
  fakeUsers["owner-token"] = { id: "owner-1", email: "o@example.com" };
  fakeUsers["cash-token"] = { id: "cash-1", email: "c@example.com" };
  fakeUsers["kit-token"] = { id: "kit-1", email: "k@example.com" };
  fakeUsers["other-token"] = { id: "stranger", email: "x@example.com" };
  db.shops.push({ id: SHOP, name: "Ravi Tea", owner_id: "owner-1", owner_phone: "9876500001", payment_mode: "cashfree", suspended: false, cf_vendor_id: "PT_X", cf_vendor_status: "ACTIVE", split_percent: 100, features: [] });
  db.shop_members.push({ shop_id: SHOP, user_id: "cash-1", role: "cashier" }, { shop_id: SHOP, user_id: "kit-1", role: "kitchen" });
  db.menu_items.push(
    { id: "tea", shop_id: SHOP, name: "Tea", category: "Tea", price: 12, available: true, counter_only: false },
    { id: "cig", shop_id: SHOP, name: "Cigarette", category: "Other", price: 18, available: true, counter_only: true },
    { id: "bun", shop_id: SHOP, name: "Bun", category: "Snacks", price: 15, available: false, counter_only: false },
    { id: "sam", shop_id: SHOP, name: "Samosa", category: "Snacks", price: 20, available: true, counter_only: false, stock: 1 },
  );
});
const call = async (token, body) => {
  const res = await counter.POST(new Request(`https://paytoken.test/api/shops/${SHOP}/counter-order`, {
    method: "POST", headers: { "content-type": "application/json", "x-forwarded-for": "10.9.9.9", ...(token ? { authorization: `Bearer ${token}` } : {}) },
    body: JSON.stringify(body),
  }), { params: Promise.resolve({ shopId: SHOP }) });
  return { status: res.status, json: await res.json() };
};

test("only signed-in shop staff who serve customers", async () => {
  assert.equal((await call(null, { lines: [{ itemId: "tea", qty: 1 }], pay: "qr" })).status, 401);
  assert.equal((await call("other-token", { lines: [{ itemId: "tea", qty: 1 }], pay: "qr" })).status, 401);
  assert.equal((await call("kit-token", { lines: [{ itemId: "tea", qty: 1 }], pay: "qr" })).status, 403);
  assert.equal(db.orders.length, 0);
});

test("payment QR: server prices, Cashfree order to the shop's bank, QR returned, no token yet", async () => {
  const r = await call("cash-token", { lines: [{ itemId: "tea", qty: 2 }, { itemId: "cig", qty: 1 }], pay: "qr", price: 1 });
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.equal(r.json.amount, 42); // 2×12 + 18 (counter-only items sell at the counter)
  assert.match(r.json.qr, /^data:image\/png;base64,/);
  const o = db.orders.find((x) => x.id === r.json.orderId);
  assert.equal(o.status, "awaiting_payment");
  assert.equal(o.payment_mode, "cashfree");
  assert.equal(o.token ?? null, null);
  const cf = globalThis.cashfreeCreated.at(-1);
  assert.equal(cf.amountRupees, 42);
  assert.equal(cf.phone, "9876500001"); // no customer number: the shop's own
  assert.deepEqual(cf.split, { vendorId: "PT_X", percent: 100 });
  assert.deepEqual(globalThis.upiQrSessions, ["session_test"]);
});

test("customer mobile is used when typed; bad numbers refused", async () => {
  const r = await call("owner-token", { lines: [{ itemId: "tea", qty: 1 }], pay: "qr", phone: "9123456789" });
  assert.equal(r.status, 200);
  assert.equal(globalThis.cashfreeCreated.at(-1).phone, "9123456789");
  assert.equal(db.orders.find((x) => x.id === r.json.orderId).notify_phone, "9123456789");
  assert.equal((await call("owner-token", { lines: [{ itemId: "tea", qty: 1 }], pay: "qr", phone: "12345" })).status, 400);
});

test("cash: token now, cash already marked received", async () => {
  const r = await call("cash-token", { lines: [{ itemId: "tea", qty: 1 }], pay: "cash" });
  assert.equal(r.status, 200, JSON.stringify(r.json));
  const o = db.orders.find((x) => x.id === r.json.orderId);
  assert.equal(o.status, "paid");
  assert.ok(o.token >= 1);
  assert.equal(r.json.token, o.token);
  assert.ok(o.cash_received_at);
  assert.equal(globalThis.cashfreeCreated.length, 0);
});

test("sold out, short stock, empty and junk orders refused", async () => {
  const s = await call("cash-token", { lines: [{ itemId: "bun", qty: 1 }], pay: "cash" });
  assert.equal(s.status, 409); assert.deepEqual(s.json.soldOut, ["bun"]);
  const l = await call("cash-token", { lines: [{ itemId: "sam", qty: 2 }], pay: "cash" });
  assert.equal(l.status, 409); assert.equal(l.json.code, "lowStock");
  for (const b of [{ lines: [], pay: "qr" }, { lines: [{ itemId: "tea", qty: 1 }], pay: "card" }, { lines: [{ itemId: "nope", qty: 1 }], pay: "qr" }, { lines: [{ itemId: "tea", qty: 0 }], pay: "qr" }]) {
    assert.equal((await call("cash-token", b)).status, 400, JSON.stringify(b));
  }
  assert.equal(db.orders.length, 0);
});

test("Cashfree gives no UPI QR (e.g. orders/pay not enabled): QR opens the order's pay page instead", async () => {
  globalThis.upiQrFail = true;
  const r = await call("cash-token", { lines: [{ itemId: "tea", qty: 1 }], pay: "qr" });
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.equal(r.json.payLink, true);
  assert.match(r.json.qr, /^data:image\/png;base64,/);
  assert.equal(db.orders[0].status, "awaiting_payment", "order stays open for the customer to pay");
});

test("QR fails because the Cashfree order itself fails: order cancelled, staff told to take cash", async () => {
  globalThis.cashfreeFail = true;
  const r = await call("cash-token", { lines: [{ itemId: "tea", qty: 1 }], pay: "qr" });
  globalThis.cashfreeFail = false;
  assert.ok(r.status >= 500);
  assert.equal(db.orders[0].status, "cancelled");
});

test("shop without online payment or without its bank linked: QR refused, cash works", async () => {
  db.shops[0].payment_mode = "phonepe";
  assert.equal((await call("cash-token", { lines: [{ itemId: "tea", qty: 1 }], pay: "qr" })).json.code, "noOnline");
  db.shops[0].payment_mode = "cashfree"; db.shops[0].cf_vendor_id = null; // money would land in Paytoken's account
  const r = await call("cash-token", { lines: [{ itemId: "tea", qty: 1 }], pay: "qr" });
  assert.equal(r.json.code, "payDown");
  assert.equal(globalThis.cashfreeCreated.length, 0);
  assert.equal((await call("cash-token", { lines: [{ itemId: "tea", qty: 1 }], pay: "cash" })).status, 200);
});

test("test-mode shop gets a sample QR (no Cashfree)", async () => {
  db.shops[0].payment_mode = "test";
  const r = await call("owner-token", { lines: [{ itemId: "tea", qty: 1 }], pay: "qr" });
  assert.equal(r.status, 200);
  assert.equal(r.json.mode, "test");
  assert.match(r.json.qr, /^data:image\/png;base64,/);
  assert.equal(globalThis.cashfreeCreated.length, 0);
});

test("paused shop refused", async () => {
  db.shops[0].suspended = true;
  assert.equal((await call("owner-token", { lines: [{ itemId: "tea", qty: 1 }], pay: "cash" })).json.code, "paused");
});
