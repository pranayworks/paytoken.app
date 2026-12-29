// "Use my own UPI ID": customers pay straight to the shop's UPI ID; staff confirm, then the token is given.
import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { db, resetDb, fakeUsers } from "./fakeDb.mjs";

process.env.SUPABASE_SERVICE_ROLE_KEY = "test-service-key-1234567890";
process.env.NEXT_PUBLIC_SITE_URL = "https://example.test";

const orders = await import("../../app/api/orders/route.js");
const status = await import("../../app/api/orders/[orderId]/route.js");
const menu = await import("../../app/api/shops/[shopId]/menu/route.js");
const check = await import("../../app/api/shops/[shopId]/upi-check/route.js");
const setting = await import("../../app/api/shops/[shopId]/upi-direct/route.js");
const { upiPayLinks, isVpa } = await import("../../lib/upiDirect.js");
const { expireUpi } = await import("../../lib/upiCheck.js");

const SHOP = "aaaaaaaa-0000-4000-8000-0000000000a1";
let ip = 50;
beforeEach(() => {
  resetDb();
  db.shops.push({ id: SHOP, name: "Ravi Tea", area: "", owner_id: "owner-1", payment_mode: "cashfree", accepting_orders: true, allow_cash: true,
    upi_direct: true, upi_vpa: "ravitea@ybl", upi_payee: "Ravi Tea Stall", features: null });
  db.menu_items.push({ id: "tea", shop_id: SHOP, name: "Tea", category: "Tea", price: 15, available: true, counter_only: false });
  db.shop_members.push({ shop_id: SHOP, user_id: "waiter-1", role: "waiter" });
  fakeUsers["owner-token"] = { id: "owner-1", email: "ravi@x.test" };
  fakeUsers["waiter-token"] = { id: "waiter-1", email: "9123456780@staff.paytoken.app" };
  fakeUsers["stranger-token"] = { id: "x-9", email: "x@x.test" };
  ip += 1;
});

async function call(mod, method, url, body, params = {}, token = "") {
  const headers = { "content-type": "application/json", "x-forwarded-for": `10.9.0.${ip}`, "user-agent": "test" };
  if (token) headers.authorization = `Bearer ${token}`;
  const init = { method, headers };
  if (body !== undefined) init.body = JSON.stringify(body);
  const res = await mod[method](new Request(`https://example.test${url}`, init), { params: Promise.resolve(params) });
  return { status: res.status, json: await res.json() };
}
const place = (body) => call(orders, "POST", "/api/orders", body);
const getOrder = (id, c) => call(status, "GET", `/api/orders/${id}?c=${encodeURIComponent(c)}`, undefined, { orderId: id });
const list = (token = "waiter-token") => call(check, "GET", `/api/shops/${SHOP}/upi-check`, undefined, { shopId: SHOP }, token);
const answer = (orderId, received, token = "waiter-token") => call(check, "POST", `/api/shops/${SHOP}/upi-check`, { orderId, received }, { shopId: SHOP }, token);

test("UPI links carry the shop's UPI ID, the exact amount and the note", () => {
  const l = upiPayLinks({ vpa: "RaviTea@YBL", payee: "Ravi <Tea>", amount: 30, code: "0042" });
  const q = new URLSearchParams(l.default.split("?")[1]);
  assert.equal(q.get("pa"), "ravitea@ybl");
  assert.equal(q.get("am"), "30.00");
  assert.equal(q.get("cu"), "INR");
  assert.equal(q.get("tn"), "Paytoken 0042");
  assert.equal(q.get("pn"), "Ravi Tea");
  assert.ok(l.phonepe.startsWith("phonepe://pay?") && l.gpay.startsWith("tez://upi/pay?") && l.paytm.startsWith("paytmmp://pay?"));
  assert.equal(isVpa("ravitea@ybl"), true);
  assert.equal(isVpa("9876543210@paytm"), true);
  for (const bad of ["ravitea", "@ybl", "a@", "a@1bank", "ravi@tea@ybl", "javascript:alert(1)@x"]) assert.equal(isVpa(bad), false, bad);
});

test("order → waiting (no token, no phone asked) → staff tap Received → token given", async () => {
  const m = await call(menu, "GET", `/api/shops/${SHOP}/menu`, undefined, { shopId: SHOP });
  assert.equal(m.json.shop.upi_own, true);
  assert.equal(m.json.shop.upi_vpa, undefined, "UPI ID isn't in the public menu");
  const r = await place({ shopId: SHOP, lines: [{ itemId: "tea", qty: 2 }], amount: 1 });
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.equal(r.json.mode, "upi");
  assert.equal(r.json.amount, 30, "price from the server");
  assert.match(r.json.upiCode, /^\d{4}$/);
  assert.match(r.json.links.default, /pa=ravitea%40ybl/);
  assert.match(r.json.links.default, /am=30\.00/);
  const row = db.orders.find((o) => o.id === r.json.orderId);
  assert.equal(row.status, "awaiting_payment");
  assert.equal(row.payment_mode, "upi");
  assert.equal(row.token ?? null, null, "no token before the shop confirms");

  let s = await getOrder(r.json.orderId, r.json.code);
  assert.equal(s.json.status, "awaiting_payment");
  assert.equal(s.json.upi.code, r.json.upiCode);
  assert.ok(s.json.upi.links.phonepe);

  const l = await list();
  assert.equal(l.status, 200);
  assert.equal(l.json.checks.length, 1);
  assert.equal(l.json.checks[0].amount, 30);
  assert.equal(l.json.checks[0].code, r.json.upiCode);
  assert.equal(l.json.checks[0].items, "2× Tea");

  const ok = await answer(r.json.orderId, true);
  assert.equal(ok.status, 200, JSON.stringify(ok.json));
  assert.ok(ok.json.token >= 1);
  assert.equal(row.status, "paid");
  assert.equal(row.payment_mode, "upi");
  assert.match(row.upi_checked_by, /^✓ 📱 9123456780/);
  s = await getOrder(r.json.orderId, r.json.code);
  assert.equal(s.json.token, ok.json.token);
  assert.equal(s.json.upi.links, undefined, "no pay buttons after paying");
  assert.equal((await list()).json.checks.length, 0);
  // tapping again is harmless
  const again = await answer(r.json.orderId, true);
  assert.equal(again.json.token, ok.json.token);
  assert.equal(db.token_counters[0].last_token, ok.json.token, "one token only");
});

test("staff tap Not received → order dropped, customer told; it can't then be marked received", async () => {
  const r = await place({ shopId: SHOP, lines: [{ itemId: "tea", qty: 1 }] });
  const no = await answer(r.json.orderId, false);
  assert.equal(no.status, 200);
  const s = await getOrder(r.json.orderId, r.json.code);
  assert.equal(s.json.status, "cancelled");
  assert.equal(s.json.upi.rejected, true);
  assert.equal((await answer(r.json.orderId, true)).status, 409);
});

test("not confirmed in 15 minutes → dropped; staff can still confirm it within the hour if the money came", async () => {
  const r = await place({ shopId: SHOP, lines: [{ itemId: "tea", qty: 1 }] });
  const row = db.orders.find((o) => o.id === r.json.orderId);
  row.created_at = new Date(Date.now() - 16 * 60000).toISOString();
  assert.equal(await expireUpi((await import("./fakeDb.mjs")).supabaseAdmin()), 1);
  assert.equal(row.status, "cancelled");
  const s = await getOrder(r.json.orderId, r.json.code);
  assert.equal(s.json.upi.rejected, false);
  const l = await list();
  assert.equal(l.json.checks[0].late, true);
  const ok = await answer(r.json.orderId, true);
  assert.equal(ok.status, 200, JSON.stringify(ok.json));
  assert.equal(row.status, "paid");
  assert.ok(row.token >= 1);
});

test("customer's own page drops it after 15 minutes too (no sweep needed)", async () => {
  const r = await place({ shopId: SHOP, lines: [{ itemId: "tea", qty: 1 }] });
  db.orders.find((o) => o.id === r.json.orderId).created_at = new Date(Date.now() - 20 * 60000).toISOString();
  assert.equal((await getOrder(r.json.orderId, r.json.code)).json.status, "cancelled");
});

test("only this shop's staff can see or confirm UPI payments", async () => {
  const r = await place({ shopId: SHOP, lines: [{ itemId: "tea", qty: 1 }] });
  assert.equal((await list("stranger-token")).status, 401);
  assert.equal((await answer(r.json.orderId, true, "stranger-token")).status, 401);
  assert.equal((await answer(r.json.orderId, true, "")).status, 401);
  assert.equal(db.orders.find((o) => o.id === r.json.orderId).status, "awaiting_payment");
});

test("a phone can't pile up more than 3 waiting UPI orders", async () => {
  for (let i = 0; i < 3; i++) assert.equal((await place({ shopId: SHOP, lines: [{ itemId: "tea", qty: 1 }] })).status, 200);
  const r = await place({ shopId: SHOP, lines: [{ itemId: "tea", qty: 1 }] });
  assert.equal(r.status, 429);
  assert.equal(r.json.code, "upiWaiting");
});

test("cash still works, and the owner's 'cash only' switch stops UPI", async () => {
  assert.equal((await place({ shopId: SHOP, pay: "cash", lines: [{ itemId: "tea", qty: 1 }] })).json.mode, "cash");
  db.shops[0].upi_paused = true;
  assert.equal((await place({ shopId: SHOP, lines: [{ itemId: "tea", qty: 1 }] })).json.code, "payDown");
});

test("setting: only the owner; a bad UPI ID is refused; turning off goes back to the usual way", async () => {
  const set = (body, token = "owner-token") => call(setting, "POST", `/api/shops/${SHOP}/upi-direct`, body, { shopId: SHOP }, token);
  assert.equal((await set({ on: true, vpa: "hacker@ybl" }, "waiter-token")).status, 403);
  assert.equal(db.shops[0].upi_vpa, "ravitea@ybl");
  assert.equal((await set({ on: true, vpa: "not a upi" })).json.code, "badVpa");
  const ok = await set({ on: true, vpa: " New.Tea@OKAXIS ", payee: "New <b>Tea</b>" });
  assert.equal(ok.status, 200, JSON.stringify(ok.json));
  assert.equal(db.shops[0].upi_vpa, "new.tea@okaxis");
  assert.equal(db.shops[0].upi_payee, "New bTeab", "no tags");
  assert.equal((await set({ on: false })).status, 200);
  assert.equal(db.shops[0].upi_direct, false);
  const r = await place({ shopId: SHOP, lines: [{ itemId: "tea", qty: 1 }], phone: "9876543210" });
  assert.notEqual(r.json.mode, "upi");
  db.shops[0].upi_vpa = "";
  assert.equal((await set({ on: true })).json.code, "badVpa", "can't turn on without a UPI ID");
});
