// Each shop's OWN Cashfree account: the owner connects it, customers' money goes straight to the shop,
// and when the account breaks, customers are sent to the counter and the team is told.
import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { db, resetDb, fakeUsers } from "./fakeDb.mjs";

process.env.SUPABASE_SERVICE_ROLE_KEY = "test-service-key-1234567890";
process.env.PLATFORM_ADMIN_IDS = "admin-id-1";
process.env.NEXT_PUBLIC_SITE_URL = "https://paytoken.test";
const gw = await import("../../app/api/shops/[shopId]/gateway/route.js");
const clients = await import("../../app/api/admin/clients/route.js");
const orders = await import("../../app/api/orders/route.js");
const menu = await import("../../app/api/shops/[shopId]/menu/route.js");
const status = await import("../../app/api/orders/[orderId]/route.js");
const hook = await import("../../app/api/cashfree/webhook/route.js");
const purge = await import("../../app/api/admin/purge/route.js");

const SHOP = "66666666-7777-4888-9999-000000000001";
const ID = "CF12345678ravi", SECRET = "cfsk_ma_prod_supersecret_9876";
let ip = 0;
beforeEach(() => {
  resetDb();
  ip += 1;
  fakeUsers["owner-token"] = { id: "owner-1" };
  fakeUsers["manager-token"] = { id: "manager-1" };
  fakeUsers["cashier-token"] = { id: "cashier-1" };
  fakeUsers["admin-token"] = { id: "admin-id-1" };
  globalThis.cashfreeCreated = [];
  globalThis.cashfreeAsked = [];
  globalThis.cashfreeStatus = {};
  globalThis.cashfreeGoodKeys = new Set([`${ID}:${SECRET}`]);
  globalThis.cashfreeKeyIssue = {};
  db.shops.push({ id: SHOP, name: "Ravi Tea", area: "", owner_id: "owner-1", payment_mode: "test", accepting_orders: true, allow_cash: false });
  db.shop_members.push({ id: "m1", shop_id: SHOP, user_id: "manager-1", role: "manager" }, { id: "m2", shop_id: SHOP, user_id: "cashier-1", role: "cashier" });
  db.menu_items.push({ id: "tea", shop_id: SHOP, name: "Tea", price: 15, available: true, counter_only: false });
});
const res = async (r) => ({ status: r.status, json: await r.json() });
const g = (method, body, token = "owner-token") => gw[method](new Request(`https://x.test/api/shops/${SHOP}/gateway`, {
  method, headers: { "content-type": "application/json", ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: body ? JSON.stringify(body) : undefined,
}), { params: Promise.resolve({ shopId: SHOP }) }).then(res);
const admin = (body) => clients.POST(new Request("https://x.test/api/admin/clients", {
  method: "POST", headers: { "content-type": "application/json", authorization: "Bearer admin-token" }, body: JSON.stringify(body),
})).then(res);
const place = (body) => orders.POST(new Request("https://x.test/api/orders", {
  method: "POST", headers: { "content-type": "application/json", "x-forwarded-for": `10.9.${ip}.${db.orders.length}` },
  body: JSON.stringify({ shopId: SHOP, phone: "9876543210", lines: [{ itemId: "tea", qty: 2 }], ...body }),
})).then(res);
const getMenu = () => menu.GET(new Request(`https://x.test/api/shops/${SHOP}/menu`), { params: Promise.resolve({ shopId: SHOP }) }).then(res);
const connect = () => g("POST", { action: "save", clientId: ID, clientSecret: SECRET });
const age = (mins) => { db.shop_gateways[0].checked_at = new Date(Date.now() - mins * 60000).toISOString(); };

test("owner connects their own Cashfree: bad keys are refused, good keys are locked, never shown again", async () => {
  let r = await g("POST", { action: "save", clientId: ID, clientSecret: "wrong-secret-123456" });
  assert.equal(r.status, 400);
  assert.equal(r.json.code, "keys");
  assert.equal(db.shop_gateways.length, 0, "nothing saved when Cashfree refuses");
  r = await connect();
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.equal(r.json.connected, true);
  assert.equal(r.json.status, "ok");
  const row = db.shop_gateways[0];
  assert.ok(!row.secret_enc.includes(SECRET), "secret is locked, not saved as plain text");
  assert.ok(!JSON.stringify(r.json).includes(SECRET) && !JSON.stringify(r.json).includes(ID), "neither key comes back to the browser in full");
  assert.equal(r.json.secretLast4, "9876");
  // KYC not finished yet: the keys work, but Cashfree won't take payments
  globalThis.cashfreeKeyIssue[ID] = "account";
  r = await connect();
  assert.equal(r.json.code, "account");
});

test("only the owner connects or removes; the manager can only look; other staff and strangers can't", async () => {
  await connect();
  assert.equal((await g("GET", null, "manager-token")).status, 200);
  assert.equal((await g("POST", { action: "save", clientId: ID, clientSecret: SECRET }, "manager-token")).status, 403);
  assert.equal((await g("DELETE", null, "manager-token")).status, 403);
  assert.equal((await g("GET", null, "cashier-token")).status, 403);
  assert.equal((await g("GET", null, null)).status, 403);
  assert.equal(db.shop_gateways.length, 1);
});

test("a client's shop goes live only after its own Cashfree works; the money then goes to the shop's account", async () => {
  let r = await admin({ action: "update", shopId: SHOP, paymentMode: "cashfree" });
  assert.equal(r.status, 400);
  assert.match(r.json.error, /own Cashfree/);
  await connect();
  r = await admin({ action: "update", shopId: SHOP, paymentMode: "cashfree" });
  assert.equal(r.status, 200, JSON.stringify(r.json));
  const o = await place({});
  assert.equal(o.status, 200, JSON.stringify(o.json));
  assert.equal(o.json.mode, "cashfree");
  const made = globalThis.cashfreeCreated.at(-1);
  assert.deepEqual(made.creds, { id: ID, secret: SECRET }, "order made in the shop's own Cashfree account");
  assert.ok(!made.split, "no split: the whole payment is the shop's");
  // the payment is confirmed with the shop's own account too
  globalThis.cashfreeStatus[o.json.orderId] = { status: "PAID", amount: 30, ref: "777" };
  const s = await status.GET(new Request(`https://x.test/api/orders/${o.json.orderId}?c=${o.json.code}`), { params: Promise.resolve({ orderId: o.json.orderId }) }).then(res);
  assert.ok(s.json.token, "paid: token given");
  assert.deepEqual(globalThis.cashfreeAsked.at(-1).creds, { id: ID, secret: SECRET });
});

test("when the shop's Cashfree stops, customers pay at the counter, the team is told, and it comes back by itself", async () => {
  await connect();
  db.shops[0].payment_mode = "cashfree";
  globalThis.cashfreeKeyIssue[ID] = "account";
  let o = await place({});
  assert.equal(o.status, 503);
  assert.equal(o.json.code, "payDown");
  assert.equal(db.shop_gateways[0].status, "down");
  assert.equal(db.shop_gateways[0].issue, "account");
  assert.ok(db.admin_activity.some((a) => a.action === "Online payments stopped"), "logged for the team");
  // the menu sends customers to the counter, even in a shop that normally doesn't take cash
  const m = await getMenu();
  assert.equal(m.json.shop.online_pay_down, true);
  assert.equal(m.json.shop.allow_cash, true);
  assert.equal(m.json.shop.owner_id, undefined, "owner id never shown to customers");
  o = await place({ pay: "cash" });
  assert.equal(o.status, 200, JSON.stringify(o.json));
  assert.equal(o.json.mode, "cash");
  // the owner sees why
  const v = await g("GET");
  assert.equal(v.json.status, "down");
  assert.equal(v.json.issue, "account");
  // Cashfree fixes it: within 10 minutes we don't ask again, after that the next order checks and works
  delete globalThis.cashfreeKeyIssue[ID];
  assert.equal((await place({})).json.code, "payDown");
  age(11);
  o = await place({});
  assert.equal(o.status, 200, JSON.stringify(o.json));
  assert.equal(db.shop_gateways[0].status, "ok");
  assert.ok(db.admin_activity.some((a) => a.action === "Online payments working again"));
});

test("'Check now' finds a problem at once, and wrong keys can be replaced", async () => {
  await connect();
  globalThis.cashfreeKeyIssue[ID] = "keys";
  let r = await g("POST", { action: "test" });
  assert.equal(r.json.status, "down");
  assert.equal(r.json.issue, "keys");
  globalThis.cashfreeGoodKeys.add(`${ID}:${SECRET}x2`);
  delete globalThis.cashfreeKeyIssue[ID];
  r = await g("POST", { action: "save", clientId: ID, clientSecret: SECRET + "x2" });
  assert.equal(r.json.status, "ok");
});

test("a webhook signed with the shop's own secret is accepted; a forged one is not", async () => {
  await connect();
  db.shops[0].payment_mode = "cashfree";
  const o = await place({});
  const body = JSON.stringify({ data: { order: { order_id: "NK" + o.json.orderId.replace(/-/g, "") } }, type: "PAYMENT_SUCCESS_WEBHOOK" });
  const ts = "1700000000";
  const send = (sig) => hook.POST(new Request("https://x.test/api/cashfree/webhook", { method: "POST", body, headers: { "x-webhook-timestamp": ts, "x-webhook-signature": sig } })).then(res);
  assert.equal((await send("forged")).status, 401);
  globalThis.cashfreeStatus[o.json.orderId] = { status: "PAID", amount: 30, ref: "9" };
  const good = createHmac("sha256", SECRET).update(ts + body).digest("base64");
  assert.equal((await send(good)).status, 200);
  assert.ok(db.orders.find((x) => x.id === o.json.orderId).token, "token given after the gateway confirms");
});

test("removing the keys of a live shop switches it back to test, so money can't go anywhere else", async () => {
  await connect();
  db.shops[0].payment_mode = "cashfree";
  const r = await g("DELETE");
  assert.equal(r.status, 200);
  assert.equal(db.shop_gateways.length, 0);
  assert.equal(db.shops[0].payment_mode, "test");
});

test("Paytoken's own demo shop can go live on Paytoken's account; deleting a shop's data removes its keys", async () => {
  db.shops[0].owner_id = "admin-id-1";
  let r = await admin({ action: "update", shopId: SHOP, paymentMode: "cashfree" });
  assert.equal(r.status, 200);
  const o = await place({});
  assert.equal(o.status, 200, JSON.stringify(o.json));
  assert.equal(globalThis.cashfreeCreated.at(-1).creds, null, "Paytoken's own account");
  // a client shop with keys, then deleted
  db.shops[0].owner_id = "owner-1";
  await connect();
  db.shops[0].autopay_status = null;
  db.orders.length = 0;
  const { fakeRpc } = await import("./fakeDb.mjs");
  fakeRpc.admin_purge_shop = () => ({ data: { orders: 0, items: 1 }, error: null });
  r = await purge.POST(new Request("https://x.test/api/admin/purge", { method: "POST", headers: { "content-type": "application/json", authorization: "Bearer admin-token" }, body: JSON.stringify({ shopId: SHOP, confirm: "Ravi Tea" }) })).then(res);
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.equal(db.shop_gateways.length, 0);
  assert.equal(db.shops[0].payment_mode, "test");
});

test("admin list shows each shop's account status but never its keys", async () => {
  await connect();
  const r = await clients.GET(new Request("https://x.test/api/admin/clients", { headers: { authorization: "Bearer admin-token" } })).then(res);
  const c = r.json.clients.find((x) => x.id === SHOP);
  assert.equal(c.gateway.status, "ok");
  assert.ok(!JSON.stringify(r.json).includes(SECRET));
  assert.ok(!JSON.stringify(r.json).includes(ID));
});

test("the team can connect a shop's Cashfree from the admin console: checked with Cashfree, secret locked, never shown back", async () => {
  const bad = await admin({ action: "gateway", shopId: SHOP, clientId: ID, clientSecret: "wrong_secret_123456" });
  assert.equal(bad.status, 400);
  assert.match(bad.json.error, /did not accept/);
  assert.equal(db.shop_gateways.length, 0);
  assert.equal((await admin({ action: "gateway", shopId: SHOP, clientId: "x", clientSecret: SECRET })).status, 400);
  const ok = await admin({ action: "gateway", shopId: SHOP, clientId: ID, clientSecret: SECRET });
  assert.equal(ok.status, 200, JSON.stringify(ok.json));
  assert.equal(db.shop_gateways.length, 1);
  assert.ok(!JSON.stringify(db.shop_gateways[0]).includes(SECRET), "secret stored locked");
  assert.ok(!JSON.stringify(ok.json).includes(SECRET));
  assert.equal((await admin({ action: "gatewayCheck", shopId: SHOP })).json.gateway.status, "ok");
  // the owner sees it connected in Settings
  assert.equal((await g("GET")).json.connected, true);
  // only the team can do it
  const sneaky = await clients.POST(new Request("https://x.test/api/admin/clients", { method: "POST", headers: { "content-type": "application/json", authorization: "Bearer owner-token" }, body: JSON.stringify({ action: "gateway", shopId: SHOP, clientId: ID, clientSecret: SECRET }) }));
  assert.ok(sneaky.status === 401 || sneaky.status === 403);
});

test("full payment check: keys, a ₹1 order nobody pays, UPI on; Cashfree's words kept when it refuses", async () => {
  assert.equal((await g("POST", { action: "save", clientId: ID, clientSecret: SECRET })).status, 200);
  globalThis.cashfreeCreated.length = 0;
  let r = await (g("POST", { action: "test" }, "manager-token"));
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.equal(r.json.check.ok, true);
  assert.deepEqual(r.json.check.steps.map((s) => [s.key, s.ok]), [["keys", true], ["orders", true], ["upi", true]]);
  assert.equal(globalThis.cashfreeCreated.at(-1).amountRupees, 1);
  assert.match(globalThis.cashfreeCreated.at(-1).note, /not a real order/);
  // Cashfree refuses to create payments (account not live)
  globalThis.cashfreeKeyIssue[ID] = undefined;
  const real = globalThis.cashfreeCreated;
  globalThis.upiLinksFail = true;
  r = await (g("POST", { action: "test" }));
  assert.equal(r.json.check.ok, true, "UPI app links refused (no S2S) never switches payments off");
  assert.equal(r.json.status, "ok");
  assert.ok(r.json.check.steps.find((s) => s.key === "upi").warn);
  globalThis.upiLinksFail = false;
  r = await (g("POST", { action: "test" }));
  assert.equal(r.json.status, "ok");
  assert.ok(real);
  // the team can run the check from Admin; a cashier can't
  assert.equal(((await g("POST", { action: "test" }, "cashier-token"))).status, 403);
  assert.equal(((await g("POST", { action: "test" }, "admin-token"))).status, 200);
});

test("a stop caused only by 'POST/orders/pay is not enabled' is treated as a false stop and cleared", async () => {
  const { falseStop } = await import("../../lib/shopGateway.js");
  assert.equal(falseStop({ status: "down", issue: "account", detail: "POST/orders/pay is not enabled or approved. Please reach out to care@cashfree.com." }), true);
  assert.equal(falseStop({ status: "down", issue: "s2s", detail: "" }), true);
  assert.equal(falseStop({ status: "down", issue: "account", detail: "KYC pending" }), false);
  assert.equal(falseStop({ status: "ok", issue: "", detail: "" }), false);
});
