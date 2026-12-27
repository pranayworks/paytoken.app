// Order on WhatsApp: pickup time allowed by the feature, the token link, and Paytoken's auto-reply webhook.
import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { db, resetDb, missingCols } from "./fakeDb.mjs";

process.env.SUPABASE_SERVICE_ROLE_KEY = "test-service-key-1234567890";
process.env.NEXT_PUBLIC_SITE_URL = "https://paytoken.test";
const orders = await import("../../app/api/orders/route.js");
const status = await import("../../app/api/orders/[orderId]/route.js");
const testPay = await import("../../app/api/orders/[orderId]/test-pay/route.js");
const hook = await import("../../app/api/whatsapp/webhook/route.js");

const SHOP = "abcd1234-5678-4abc-8def-0123456789ab";
const OTHER = "abcd9999-5678-4abc-8def-0123456789ab";
const WA_ENV = { WHATSAPP_TOKEN: "wa-token", WHATSAPP_PHONE_NUMBER_ID: "111", WHATSAPP_APP_SECRET: "app-secret-xyz", WHATSAPP_VERIFY_TOKEN: "verify-me", WHATSAPP_ORDER_NUMBER: "919000000001" };
let ip = 10;
let sent = [];
const realFetch = globalThis.fetch;

beforeEach(() => {
  resetDb(); ip += 1; sent = [];
  for (const k of Object.keys(WA_ENV)) delete process.env[k];
  db.app_secrets = []; db.wa_customers = [];
  db.shops.push(
    { id: SHOP, name: "Ravi Tea", slug: "ravi-tea", owner_id: "o1", payment_mode: "test", accepting_orders: true, allow_cash: true, suspended: false, features: ["wa_order"], wa_order_phone: "9876543210" },
    { id: OTHER, name: "Other Tea", slug: null, owner_id: "o2", payment_mode: "test", accepting_orders: true, allow_cash: true, suspended: false, features: [], wa_order_phone: null },
  );
  db.menu_items.push({ id: "tea", shop_id: SHOP, name: "Tea", category: "Tea", price: 12, available: true, counter_only: false },
    { id: "tea2", shop_id: OTHER, name: "Tea", category: "Tea", price: 10, available: true, counter_only: false });
  globalThis.fetch = async (url, init = {}) => {
    if (String(url).startsWith("https://graph.facebook.com/")) { sent.push({ url: String(url), body: JSON.parse(init.body) }); return new Response(JSON.stringify({ messages: [{ id: "wamid.x" }] }), { status: 200 }); }
    return realFetch(url, init);
  };
});
const call = async (mod, method, url, body, params = {}) => {
  const init = { method, headers: { "content-type": "application/json", "x-forwarded-for": `10.8.0.${ip}` } };
  if (body !== undefined) init.body = JSON.stringify(body);
  const res = await mod[method](new Request(`https://paytoken.test${url}`, init), { params: Promise.resolve(params) });
  return { status: res.status, json: await res.json() };
};
const place = (shopId, body) => call(orders, "POST", "/api/orders", { shopId, lines: [{ itemId: shopId === SHOP ? "tea" : "tea2", qty: 1 }], ...body });
const paidOrder = async (shopId = SHOP) => {
  const o = (await place(shopId, {})).json;
  assert.ok(o.orderId, JSON.stringify(o));
  await call(testPay, "POST", `/api/orders/${o.orderId}/test-pay`, { code: o.code }, { orderId: o.orderId });
  return o;
};
const tokenInfo = async (o) => (await call(status, "GET", `/api/orders/${o.orderId}?c=${o.code}`, undefined, { orderId: o.orderId })).json;
const wait = () => new Promise((r) => setTimeout(r, 30));

test("a shop with WhatsApp ordering takes 'on my way' orders even without the schedule feature", async () => {
  const r = await place(SHOP, { arriveIn: 15 });
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.ok(db.orders.at(-1).pickup_at, "pickup time saved for the counter screen");
  assert.equal((await place(OTHER, { arriveIn: 15 })).json.code, "noSchedule", "shops without either feature still refuse");
});

test("token shows 'order on WhatsApp' with the shop's own number, only with the feature and once paid", async () => {
  const unpaid = (await place(SHOP, {})).json;
  assert.equal((await tokenInfo(unpaid)).waLink, "", "not before paying");
  const o = await paidOrder();
  assert.equal((await tokenInfo(o)).waLink, "https://wa.me/919876543210?text=Hi");
  const other = await paidOrder(OTHER);
  assert.equal((await tokenInfo(other)).waLink, "", "no feature, no link");
});

test("without the shop's number, the token uses Paytoken's number only when it's fully set up", async () => {
  db.shops[0].wa_order_phone = null;
  const o = await paidOrder();
  assert.equal((await tokenInfo(o)).waLink, "", "nothing set up");
  Object.assign(process.env, WA_ENV);
  const link = (await tokenInfo(o)).waLink;
  assert.match(link, /^https:\/\/wa\.me\/919000000001\?text=/);
  assert.match(decodeURIComponent(link), /PT-ABCD1234/);
});

test("old database (update 048 not run): the token page still works, just without the link", async () => {
  const o = await paidOrder();
  missingCols.add("wa_order_phone");
  const info = await tokenInfo(o);
  assert.equal(info.status, "paid");
  assert.equal(info.waLink, "");
});

// ---------- Paytoken's WhatsApp number: auto-reply webhook ----------
const sign = (raw, secret = WA_ENV.WHATSAPP_APP_SECRET) => `sha256=${createHmac("sha256", secret).update(raw).digest("hex")}`;
const msg = (from, text, id) => ({ object: "whatsapp_business_account", entry: [{ changes: [{ value: { metadata: { phone_number_id: "111" }, messages: [{ from, id, type: "text", text: { body: text } }] } }] }] });
const post = async (payload, sig) => {
  const raw = JSON.stringify(payload);
  const res = await hook.POST(new Request("https://paytoken.test/api/whatsapp/webhook", { method: "POST", headers: { "content-type": "application/json", "x-hub-signature-256": sig ?? sign(raw) }, body: raw }));
  await wait();
  return res.status;
};

test("webhook check from Meta: right token answers the challenge, wrong token is refused", async () => {
  Object.assign(process.env, WA_ENV);
  const ok = await hook.GET(new Request("https://paytoken.test/api/whatsapp/webhook?hub.mode=subscribe&hub.verify_token=verify-me&hub.challenge=12345"));
  assert.equal(ok.status, 200);
  assert.equal(await ok.text(), "12345");
  const bad = await hook.GET(new Request("https://paytoken.test/api/whatsapp/webhook?hub.mode=subscribe&hub.verify_token=nope&hub.challenge=1"));
  assert.equal(bad.status, 403);
});

test("webhook refuses unsigned or badly signed messages, and is off until set up", async () => {
  assert.equal(await post(msg("919811111111", "Hi", "m0"), "sha256=00"), 503, "no app secret yet");
  Object.assign(process.env, WA_ENV);
  assert.equal(await post(msg("919811111111", "Hi", "m1"), "sha256=00"), 401);
  assert.equal(await post(msg("919811111111", "Hi", "m2"), sign("other body")), 401);
  assert.equal(sent.length, 0);
});

test("first 'Hi' with the shop code gets the menu link; next plain 'Hi' gets the same shop; the number is never stored", async () => {
  Object.assign(process.env, WA_ENV);
  assert.equal(await post(msg("919811111111", "Hi Ravi Tea (PT-ABCD1234)", "m1")), 200);
  assert.equal(sent.length, 1);
  assert.equal(sent[0].body.to, "919811111111");
  assert.match(sent[0].body.text.body, /Ravi Tea[\s\S]*https:\/\/paytoken\.test\/ravi-tea\?via=wa/);
  assert.equal(db.wa_customers.length, 1);
  assert.ok(!JSON.stringify(db.wa_customers).includes("9811111111"), "only a one-way code is kept");
  // Same message delivered twice by Meta: no second reply.
  await post(msg("919811111111", "Hi Ravi Tea (PT-ABCD1234)", "m1"));
  assert.equal(sent.length, 1);
  // A minute later, a plain "hi".
  db.wa_customers[0].replied_at = new Date(Date.now() - 2 * 60000).toISOString();
  await post(msg("919811111111", "hi", "m3"));
  assert.equal(sent.length, 2);
  assert.match(sent[1].body.text.body, /ravi-tea\?via=wa/);
});

test("floods are slowed down: at most one reply a minute to the same customer", async () => {
  Object.assign(process.env, WA_ENV);
  await post(msg("919822222222", "Hi (PT-ABCD1234)", "a1"));
  await post(msg("919822222222", "hi", "a2"));
  await post(msg("919822222222", "hello?", "a3"));
  assert.equal(sent.length, 1);
});

test("unknown customer gets a short how-to; shop without the feature or paused gets no reply", async () => {
  Object.assign(process.env, WA_ENV);
  await post(msg("919833333333", "hi", "u1"));
  assert.equal(sent.length, 1);
  assert.match(sent[0].body.text.body, /scanning its Paytoken QR/);
  await post(msg("919844444444", "Hi (PT-ABCD9999)", "u2"));
  assert.equal(sent.length, 1, "Other Tea has no WhatsApp ordering");
  db.shops[0].suspended = true;
  await post(msg("919855555555", "Hi (PT-ABCD1234)", "u3"));
  assert.equal(sent.length, 1, "paused shop");
});

test("messages for another WhatsApp number are ignored", async () => {
  Object.assign(process.env, WA_ENV);
  const p = msg("919866666666", "Hi (PT-ABCD1234)", "x1");
  p.entry[0].changes[0].value.metadata.phone_number_id = "999";
  assert.equal(await post(p), 200);
  assert.equal(sent.length, 0);
});

test.after(() => { globalThis.fetch = realFetch; for (const k of Object.keys(WA_ENV)) delete process.env[k]; });
