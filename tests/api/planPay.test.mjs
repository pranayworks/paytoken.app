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
  db.plan_upi_claims = [];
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

test("plan emails to the owner: 3 days before, the day after the end, and when paused, each only once", async () => {
  process.env.GOOGLE_SCRIPT_URL = "https://script.google.test/exec";
  process.env.GOOGLE_SCRIPT_SECRET = "s3cret";
  const { authUsers } = await import("./fakeDb.mjs");
  authUsers.push({ id: "owner-1", email: "ravi@example.com" });
  const sent = [];
  const realFetch = globalThis.fetch;
  globalThis.fetch = async (url, init) => { if (String(url).startsWith("https://script.google.test")) { sent.push(JSON.parse(init.body)); return new Response('{"ok":true}'); } return realFetch(url, init); };
  try {
    const s = db.shops[0];
    s.paid_until = addDays(today, 5); // 5 days left: too early
    await cron();
    assert.equal(sent.filter((x) => x.action === "email" && x.to === "ravi@example.com").length, 0);
    s.paid_until = addDays(today, 3);
    await cron();
    await cron(); // same day again: no second email
    let mine = sent.filter((x) => x.to === "ravi@example.com");
    assert.equal(mine.length, 1);
    assert.match(mine[0].subject, /renews on/);
    assert.equal(mine[0].secret, "s3cret");
    s.paid_until = addDays(today, -1);
    await cron();
    mine = sent.filter((x) => x.to === "ravi@example.com");
    assert.equal(mine.length, 2);
    assert.match(mine[1].subject, /ended/);
    s.paid_until = addDays(today, -4);
    s.owner_notice_for = s.paid_until; s.owner_notice_stage = "ended";
    await cron();
    mine = sent.filter((x) => x.to === "ravi@example.com");
    assert.match(mine.at(-1).subject, /paused/);
    assert.ok(sent.some((x) => x.to === "team" && /paused for an unpaid plan/.test(x.subject)), "you get the pause email from your Gmail");
  } finally {
    globalThis.fetch = realFetch;
    delete process.env.GOOGLE_SCRIPT_URL; delete process.env.GOOGLE_SCRIPT_SECRET;
  }
});

test("every payment is written to your sheet: Pay now, with the shop, amount and plan dates", async () => {
  process.env.GOOGLE_SCRIPT_URL = "https://script.google.test/exec";
  process.env.GOOGLE_SCRIPT_SECRET = "s3cret";
  const sent = [];
  const realFetch = globalThis.fetch;
  globalThis.fetch = async (url, init) => { sent.push(JSON.parse(init.body)); return new Response('{"ok":true}'); };
  try {
    const r = await pay();
    globalThis.cashfreeStatus[r.json.paymentId] = { status: "PAID", amount: 2000, ref: "901" };
    await check(r.json.paymentId);
    const row = sent.find((x) => x.action === "payment");
    assert.ok(row, "sent to the sheet");
    assert.equal(row.payment.shop, "Ravi Tea");
    assert.equal(row.payment.amount, 2000);
    assert.equal(row.payment.ref, "CF-901");
    assert.ok(row.payment.to > today);
  } finally {
    globalThis.fetch = realFetch;
    delete process.env.GOOGLE_SCRIPT_URL; delete process.env.GOOGLE_SCRIPT_SECRET;
  }
});

// ---- Yearly: the owner can pick 1 month or 1 year when paying ----
const choicesOf = () => planPay.GET(new Request(`https://x.test/api/shops/${SHOP}/plan-pay?choices=1`, { headers: { authorization: "Bearer owner-token" } }), { params: Promise.resolve({ shopId: SHOP }) }).then(res);
const withPlan = (yearly) => { db.plans = [{ id: "p1", key: "chai", monthly_price: 2000, yearly_price: yearly }]; db.shops[0].plan_key = "chai"; };

test("yearly: offered only when the plan has a yearly price cheaper than 12 months", async () => {
  withPlan(null);
  let c = await choicesOf();
  assert.equal(c.status, 200, JSON.stringify(c.json));
  assert.equal(c.json.monthly, 2000);
  assert.equal(c.json.yearly, null);
  assert.equal((await pay({ cycle: "yearly" })).json.code, "noCycle", "no yearly price: refused");
  withPlan(30000);
  assert.equal((await choicesOf()).json.yearly, null, "dearer than 12 months: not shown");
  withPlan(20000);
  c = await choicesOf();
  assert.equal(c.json.yearly, 20000);
  assert.equal(c.json.saving, 4000);
  // only the owner sees it
  const staff = await planPay.GET(new Request(`https://x.test/api/shops/${SHOP}/plan-pay?choices=1`, { headers: { authorization: "Bearer cashier-token" } }), { params: Promise.resolve({ shopId: SHOP }) }).then(res);
  assert.equal(staff.status, 403);
});

test("yearly: paying for a year extends the plan 12 months and moves the shop to yearly billing", async () => {
  withPlan(20000);
  const r = await pay({ cycle: "yearly", amount: 1 });
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.equal(r.json.amount, 20000, "price from the server, never the browser");
  assert.equal(globalThis.cashfreeCreated.at(-1).amountRupees, 20000);
  assert.equal(db.plan_orders.at(-1).months, 12);
  globalThis.cashfreeStatus[r.json.paymentId] = { status: "PAID", amount: 2000, ref: "y1" };
  assert.equal((await check(r.json.paymentId)).json.status, "awaiting", "a month's money for a yearly order is refused");
  globalThis.cashfreeStatus[r.json.paymentId] = { status: "PAID", amount: 20000, ref: "y2" };
  assert.equal((await check(r.json.paymentId)).json.status, "paid");
  const s = db.shops[0];
  assert.equal(s.billing_cycle, "yearly");
  assert.equal(s.plan_amount, 20000);
  const { addMonths } = await import("../../lib/dates.js");
  assert.equal(s.paid_until, addMonths(today, 12));
  assert.equal(db.client_payments.at(-1).amount, 20000);
  // next renewal: yearly is now the shop's own price; monthly comes from the plan list
  const c = await choicesOf();
  assert.equal(c.json.cycle, "yearly");
  assert.equal(c.json.yearly, 20000);
  assert.equal(c.json.monthly, 2000);
  // paying the same order twice records it once
  await check(r.json.paymentId);
  assert.equal(db.client_payments.filter((p) => p.amount === 20000).length, 1);
});

test("yearly: a custom monthly price stays; monthly pay keeps the shop monthly", async () => {
  withPlan(20000);
  db.shops[0].plan_amount = 1500; // special price
  const c = await choicesOf();
  assert.equal(c.json.monthly, 1500);
  const r = await pay({ cycle: "monthly" });
  assert.equal(r.json.amount, 1500);
  globalThis.cashfreeStatus[r.json.paymentId] = { status: "PAID", amount: 1500, ref: "m1" };
  await check(r.json.paymentId);
  assert.equal(db.shops[0].billing_cycle, "monthly");
  assert.equal(db.shops[0].plan_amount, 1500);
});

test("yearly: not offered on top of an active AutoPay (it would charge twice)", async () => {
  withPlan(20000);
  db.shops[0].autopay_status = "ACTIVE";
  db.shops[0].paid_until = "2099-01-01"; db.shops[0].suspended = false;
  assert.equal((await choicesOf()).json.yearly, null);
  assert.equal((await pay({ cycle: "yearly" })).json.code, "autopay", "no hand payment on top of AutoPay");
  assert.equal((await pay({ cycle: "monthly" })).json.code, "autopay");
  // plan ended (AutoPay failed): paying by hand is allowed again
  db.shops[0].paid_until = "2020-01-01";
  assert.equal((await pay({ cycle: "monthly" })).status, 200);
});

// ---- Owner's own Paytoken bills ----
const bills = await import("../../app/api/shops/[shopId]/plan-bills/route.js");
const billsOf = (token = "owner-token", q = "") => bills.GET(new Request(`https://x.test/api/shops/${SHOP}/plan-bills${q}`, { headers: { authorization: `Bearer ${token}` } }), { params: Promise.resolve({ shopId: SHOP }) });

test("plan bills: the owner sees only their own shop's payments; staff can't", async () => {
  db.client_payments.push({ id: "aaaaaaaa-1111-4111-8111-000000000001", shop_id: SHOP, amount: 799, paid_on: "2026-12-01", method: "upi", invoice_seq: 7, period_from: "2026-12-01", period_to: "2027-01-01", kind: "plan" },
    { id: "aaaaaaaa-1111-4111-8111-000000000002", shop_id: "other-shop", amount: 999, paid_on: "2026-12-02", method: "upi", invoice_seq: 8, kind: "plan" });
  const r = await res(await billsOf());
  assert.equal(r.status, 200);
  assert.equal(r.json.bills.length, 1);
  assert.equal(r.json.bills[0].amount, 799);
  assert.equal(r.json.bills[0].no, "PT-2026-0007");
  assert.equal((await billsOf("cashier-token")).status, 403);
  assert.equal((await billsOf("owner-token", "?id=aaaaaaaa-1111-4111-8111-000000000002")).status, 404, "another shop's bill is not found");
});


// ---- Plan paid straight to Paytoken's UPI ID; the team confirms ----
const { confirmUpiClaim } = await import("../../lib/planPay.js");
const claim = (body) => pay({ action: "upiClaim", ...body });

test("UPI to Paytoken: needs the UPI ID set; a real 12-digit UTR; then the team confirms and the plan extends", async () => {
  assert.equal((await claim({ cycle: "monthly", utr: "123456789012" })).json.code, "noUpi");
  db.admin_settings.push({ key: "plan_upi_id", value: "paytoken@okaxis" }, { key: "plan_upi_name", value: "Paytoken" });
  const c = await choicesOf();
  assert.deepEqual(c.json.upi, { vpa: "paytoken@okaxis", name: "Paytoken" });
  assert.equal((await claim({ cycle: "monthly", utr: "12345" })).json.code, "utr");
  const r = await claim({ cycle: "monthly", utr: "1234 5678 9012", amount: 1 });
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.equal(r.json.amount, 2000, "price from the server");
  assert.equal(db.plan_upi_claims.length, 1);
  assert.equal(db.plan_upi_claims[0].status, "pending");
  assert.equal((await choicesOf()).json.pendingUpi.amount, 2000);
  assert.equal((await claim({ cycle: "monthly", utr: "123456789012" })).json.code, "dupUtr", "same UTR twice refused");
  assert.equal((await pay({ action: "upiClaim", cycle: "monthly", utr: "999999999999" }, "cashier-token")).status, 403, "only the owner");
  // the shop is not paused automatically while it waits
  db.shops[0].paid_until = addDays(today, -10);
  await cron();
  assert.equal(db.shops[0].suspended, false);
  // team confirms → plan extends 1 month from today (it had ended), bill recorded, only once
  const ok = await confirmUpiClaim((await import("./fakeDb.mjs")).supabaseAdmin(), db.plan_upi_claims[0].id, "team@x");
  assert.equal(ok.ok, true);
  const { addMonths } = await import("../../lib/dates.js");
  assert.equal(db.shops[0].paid_until, addMonths(today, 1));
  assert.equal(db.client_payments.filter((p) => p.ref === "UPI-123456789012").length, 1);
  assert.equal((await confirmUpiClaim((await import("./fakeDb.mjs")).supabaseAdmin(), db.plan_upi_claims[0].id)).already, true);
  assert.equal(db.client_payments.filter((p) => p.ref === "UPI-123456789012").length, 1, "confirm twice = one bill");
});
