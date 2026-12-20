// Unpaid plans: shops are paused by themselves after the grace days, and the owner can "Pay now",
// which records the payment, extends the plan and switches the shop back on, with no one from Paytoken involved.
import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { db, resetDb, fakeUsers } from "./fakeDb.mjs";

process.env.SUPABASE_SERVICE_ROLE_KEY = "test-service-key-1234567890";
process.env.PLATFORM_ADMIN_IDS = "admin-id-1";
process.env.NEXT_PUBLIC_SITE_URL = "https://paytoken.test";
const renewals = await import("../../app/api/cron/renewals/route.js");
const planPay = await import("../../app/api/shops/[shopId]/plan-pay/route.js");
const hook = await import("../../app/api/cashfree/webhook/route.js");
const { addDays, indiaToday } = await import("../../lib/dates.js");

const SHOP = "77777777-8888-4999-aaaa-000000000001";
const today = indiaToday();
beforeEach(() => {
  resetDb();
  delete process.env.PAUSE_AFTER_DAYS;
  process.env.CRON_SECRET = "cron-secret-123456";
  fakeUsers["owner-token"] = { id: "owner-1" };
  fakeUsers["cashier-token"] = { id: "cashier-1" };
  globalThis.cashfreeCreated = [];
  globalThis.cashfreeStatus = {};
  db.shops.push({ id: SHOP, name: "Ravi Tea", area: "", owner_id: "owner-1", owner_phone: "9876543210", plan_name: "Chai", plan_amount: 2000, billing_cycle: "monthly", paid_until: addDays(today, -5), suspended: false });
  db.shop_members.push({ id: "m1", shop_id: SHOP, user_id: "cashier-1", role: "cashier" });
  db.plan_orders = [];
});
const res = async (r) => ({ status: r.status, json: await r.json() });
const cron = () => renewals.GET(new Request("https://x.test/api/cron/renewals", { headers: { authorization: "Bearer cron-secret-123456" } })).then(res);
const pay = (body = {}, token = "owner-token") => planPay.POST(new Request(`https://x.test/api/shops/${SHOP}/plan-pay`, {
  method: "POST", headers: { "content-type": "application/json", authorization: `Bearer ${token}` }, body: JSON.stringify(body),
}), { params: Promise.resolve({ shopId: SHOP }) }).then(res);
const check = (id) => planPay.GET(new Request(`https://x.test/api/shops/${SHOP}/plan-pay?po=${id}`, { headers: { authorization: "Bearer owner-token" } }), { params: Promise.resolve({ shopId: SHOP }) }).then(res);

test("a shop unpaid 3 days after its plan ended is paused by itself; one still in its grace days is not", async () => {
  db.shops.push(
    { id: "s-grace", name: "Grace Shop", owner_id: "o2", plan_amount: 2000, paid_until: addDays(today, -2), suspended: false },
    { id: "s-demo", name: "Demo", owner_id: "admin-id-1", plan_amount: 0, paid_until: addDays(today, -30), suspended: false },
    { id: "s-gone", name: "Deleted shop", owner_id: "admin-id-1", paid_until: addDays(today, -30), suspended: true, admin_note: "Data deleted on 1 Dec 2026" },
  );
  const r = await cron();
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.equal(r.json.autoPaused, 1);
  const s = db.shops.find((x) => x.id === SHOP);
  assert.equal(s.suspended, true);
  assert.ok(s.auto_paused_at);
  assert.equal(db.shops.find((x) => x.id === "s-grace").suspended, false, "still in grace days");
  assert.equal(db.shops.find((x) => x.id === "s-demo").suspended, false, "Paytoken's own demo shop is never paused");
  assert.ok(db.admin_activity.some((a) => a.action === "Paused automatically" && a.target_name === "Ravi Tea"));
  // running again the same day changes nothing
  assert.equal((await cron()).json.autoPaused, 0);
});

test("grace days can be changed in Vercel (PAUSE_AFTER_DAYS)", async () => {
  process.env.PAUSE_AFTER_DAYS = "7";
  assert.equal((await cron()).json.autoPaused, 0, "5 days late, 7 days of grace");
});

test("Pay now: the owner pays, the plan is extended by a month, the shop switches back on, and an invoice row is made", async () => {
  db.shops[0].suspended = true;
  db.shops[0].auto_paused_at = new Date().toISOString();
  const r = await pay();
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.equal(r.json.amount, 2000, "the amount comes from the plan, never from the browser");
  const made = globalThis.cashfreeCreated.at(-1);
  assert.equal(made.creds, null, "Paytoken's own Cashfree account");
  assert.ok(!made.split);
  assert.equal(made.amountRupees, 2000);
  // not paid yet: nothing changes
  assert.equal((await check(r.json.paymentId)).json.status, "awaiting");
  assert.equal(db.shops[0].suspended, true);
  // a smaller payment is never accepted
  globalThis.cashfreeStatus[r.json.paymentId] = { status: "PAID", amount: 1, ref: "x" };
  assert.equal((await check(r.json.paymentId)).json.status, "awaiting");
  globalThis.cashfreeStatus[r.json.paymentId] = { status: "PAID", amount: 2000, ref: "555" };
  const c = await check(r.json.paymentId);
  assert.equal(c.json.status, "paid");
  assert.equal(c.json.paidUntil, db.shops[0].paid_until);
  assert.ok(db.shops[0].paid_until > today, "a month from today, since the plan had already ended");
  assert.equal(db.shops[0].suspended, false, "switched back on by itself");
  assert.equal(db.shops[0].auto_paused_at, null);
  assert.equal(db.client_payments.length, 1);
  assert.equal(db.client_payments[0].amount, 2000);
  assert.equal(db.client_payments[0].ref, "CF-555");
  // the webhook for the same payment doesn't record it twice
  const body = JSON.stringify({ data: { order: { order_id: "NK" + r.json.paymentId.replace(/-/g, "") } } });
  const h = await hook.POST(new Request("https://x.test/api/cashfree/webhook", { method: "POST", body, headers: { "x-webhook-timestamp": "1", "x-webhook-signature": "valid-signature" } }));
  assert.equal(h.status, 200);
  assert.equal(db.client_payments.length, 1, "recorded once");
});

test("the webhook alone also completes a Pay now payment", async () => {
  const r = await pay();
  globalThis.cashfreeStatus[r.json.paymentId] = { status: "PAID", amount: 2000, ref: "777" };
  const body = JSON.stringify({ data: { order: { order_id: "NK" + r.json.paymentId.replace(/-/g, "") } } });
  await hook.POST(new Request("https://x.test/api/cashfree/webhook", { method: "POST", body, headers: { "x-webhook-timestamp": "1", "x-webhook-signature": "valid-signature" } }));
  assert.equal(db.client_payments.length, 1);
  assert.ok(db.shops[0].paid_until > today);
});

test("only the owner can pay; no plan price = no payment; too many tries are slowed down", async () => {
  assert.equal((await pay({}, "cashier-token")).status, 403);
  db.shops[0].plan_amount = 0;
  assert.equal((await pay()).json.code, "noPlan");
  db.shops[0].plan_amount = 2000;
  for (let i = 0; i < 5; i++) assert.equal((await pay()).status, 200);
  assert.equal((await pay()).status, 429);
});
