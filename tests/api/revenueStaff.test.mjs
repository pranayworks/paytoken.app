// Team revenue dashboard API and the owner's staff performance API.
import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { db, resetDb, fakeUsers, fakeRpc, authUsers, missingCols } from "./fakeDb.mjs";

process.env.SUPABASE_SERVICE_ROLE_KEY = "test-service-key-1234567890";
process.env.PLATFORM_ADMIN_IDS = "admin-id-1";
const revenue = await import("../../app/api/admin/revenue/route.js");
const perf = await import("../../app/api/shops/[shopId]/staff-performance/route.js");

const SHOP = "11111111-2222-4333-8444-555555555555";
const today = () => new Date(Date.now() + 5.5 * 3600000).toISOString().slice(0, 10);
const plusDays = (n) => { const d = new Date(`${today()}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };

beforeEach(() => {
  resetDb();
  db.staff_attendance = [];
  fakeUsers["admin-token"] = { id: "admin-id-1", email: "team@paytoken.test" };
  fakeUsers["owner-token"] = { id: "owner-1", email: "ravi@example.com" };
  fakeUsers["mgr-token"] = { id: "mgr-1", email: "m@example.com" };
  fakeUsers["cash-token"] = { id: "cash-1", email: "c@example.com" };
  authUsers.push({ id: "owner-1", email: "ravi@example.com", user_metadata: { name: "Ravi" } });
  db.shops.push(
    { id: SHOP, name: "Ravi Tea", area: "Madhapur", owner_id: "owner-1", owner_phone: "9876500001", plan_name: "Chai", plan_amount: 899, billing_cycle: "monthly", paid_until: plusDays(3), suspended: false, created_at: "2026-10-01T00:00:00Z", features: ["staff"] },
    { id: "22222222-2222-4333-8444-555555555555", name: "Late Tea", owner_id: "o2", owner_phone: "9876500002", plan_amount: 1499, billing_cycle: "monthly", paid_until: plusDays(-4), suspended: false, created_at: "2026-10-01T00:00:00Z", features: [] },
  );
  db.shop_members.push({ shop_id: SHOP, user_id: "mgr-1", name: "Mona", role: "manager" }, { shop_id: SHOP, user_id: "cash-1", name: "Anil", role: "cashier" });
  fakeRpc.client_usage = async () => ({ data: [], error: null });
});
const call = async (mod, method, url, token, body, params = {}) => {
  const init = { method, headers: { "content-type": "application/json", ...(token ? { authorization: `Bearer ${token}` } : {}) } };
  if (body !== undefined) init.body = JSON.stringify(body);
  const res = await mod[method](new Request(`https://paytoken.test${url}`, init), { params: Promise.resolve(params) });
  return { status: res.status, json: await res.json() };
};

test("revenue: team only", async () => {
  assert.equal((await call(revenue, "GET", "/api/admin/revenue")).status, 403);
  assert.equal((await call(revenue, "GET", "/api/admin/revenue", "owner-token")).status, 403);
  assert.equal((await call(revenue, "PATCH", "/api/admin/revenue", "owner-token", { key: "monthly_costs", value: 1 })).status, 403);
});

test("revenue: profit vs target, dues with a ready reminder message, editable costs and target", async () => {
  db.client_payments.push({ shop_id: SHOP, amount: 899, paid_on: today() });
  const r = (await call(revenue, "GET", "/api/admin/revenue", "admin-token")).json;
  assert.equal(r.mrr, 899, "only the shop whose plan is still running");
  assert.equal(r.costs, 5000);
  assert.equal(r.profit, 899 - 5000);
  assert.equal(r.target, 100000);
  assert.equal(r.receivedThisMonth, 899);
  assert.deepEqual(r.newPaying.map((s) => s.name), ["Ravi Tea"]);
  assert.deepEqual(r.dues.map((d) => d.name), ["Late Tea", "Ravi Tea"]);
  assert.match(r.dues[0].message, /Hi Late Tea, this is Paytoken/);
  assert.deepEqual(r.atRisk.map((s) => s.name), ["Late Tea", "Ravi Tea"]);

  assert.equal((await call(revenue, "PATCH", "/api/admin/revenue", "admin-token", { key: "monthly_costs", value: 6000 })).status, 200);
  assert.equal((await call(revenue, "PATCH", "/api/admin/revenue", "admin-token", { key: "profit_target", value: 150000 })).status, 200);
  assert.equal((await call(revenue, "PATCH", "/api/admin/revenue", "admin-token", { key: "monthly_costs", value: -1 })).status, 400);
  assert.equal((await call(revenue, "PATCH", "/api/admin/revenue", "admin-token", { key: "monthly_costs", value: 12.5 })).status, 400);
  assert.equal((await call(revenue, "PATCH", "/api/admin/revenue", "admin-token", { key: "clients_target", value: 5 })).status, 400, "only these two settings");
  const r2 = (await call(revenue, "GET", "/api/admin/revenue", "admin-token")).json;
  assert.equal(r2.costs, 6000);
  assert.equal(r2.target, 150000);
});

const t = (hhmm) => `${today()}T${hhmm}:00+05:30`;
test("staff performance: owner and manager see it, cashier and strangers don't", async () => {
  const url = `/api/shops/${SHOP}/staff-performance`;
  assert.equal((await call(perf, "GET", url, null, undefined, { shopId: SHOP })).status, 401);
  assert.equal((await call(perf, "GET", url, "cash-token", undefined, { shopId: SHOP })).status, 403);
  assert.equal((await call(perf, "GET", url, "admin-token", undefined, { shopId: SHOP })).status, 401, "not in this shop");
  assert.equal((await call(perf, "GET", url, "mgr-token", undefined, { shopId: SHOP })).status, 200);
  assert.equal((await call(perf, "GET", url, "owner-token", undefined, { shopId: SHOP })).status, 200);
  db.shops[0].features = ["print"];
  assert.equal((await call(perf, "GET", url, "owner-token", undefined, { shopId: SHOP })).status, 403, "staff logins not on the plan");
});

test("staff performance: who served what today, with hours from attendance", async () => {
  db.orders.push(
    { id: "o1", shop_id: SHOP, day: today(), status: "handed_over", amount: 30, paid_at: t("09:00"), ready_at: t("09:05"), handed_over_at: t("09:06"), ready_by: "owner-1", handed_by: "cash-1" },
    { id: "o2", shop_id: SHOP, day: today(), status: "paid", amount: 20, paid_at: t("09:10"), ready_at: null, handed_over_at: null, ready_by: null, handed_by: null },
    { id: "o3", shop_id: SHOP, day: plusDays(-3), status: "handed_over", amount: 99, paid_at: t("09:00"), handed_by: "cash-1" },
    { id: "o4", shop_id: SHOP, day: today(), status: "cancelled", amount: 50, handed_by: "cash-1" },
  );
  db.staff_attendance.push({ shop_id: SHOP, user_id: "cash-1", day: today(), in_at: t("08:00"), out_at: t("10:00"), breaks: [] });
  const r = (await call(perf, "GET", `/api/shops/${SHOP}/staff-performance?days=1`, "owner-token", undefined, { shopId: SHOP })).json;
  assert.equal(r.recording, true);
  assert.equal(r.total, 2, "today's paid / handed over only");
  assert.equal(r.notRecorded, 1);
  const by = Object.fromEntries(r.rows.map((x) => [x.name, x]));
  assert.equal(by.Anil.handed, 1); assert.equal(by.Anil.sales, 30); assert.equal(by.Anil.minutes, 120);
  assert.equal(by.Ravi.readied, 1); assert.equal(by.Ravi.avgPrepMin, 5);
  assert.equal(by.Mona.handed, 0);
  const week = (await call(perf, "GET", `/api/shops/${SHOP}/staff-performance?days=7`, "owner-token", undefined, { shopId: SHOP })).json;
  assert.equal(week.total, 3);
  assert.equal(week.days, 7);
  const tooMany = (await call(perf, "GET", `/api/shops/${SHOP}/staff-performance?days=999&day=2099-01-01`, "owner-token", undefined, { shopId: SHOP })).json;
  assert.equal(tooMany.days, 31, "at most 31 days");
  assert.equal(tooMany.to, today(), "future dates fall back to today");
});

test("staff performance: database without update 050 says so instead of failing", async () => {
  db.orders.push({ id: "o1", shop_id: SHOP, day: today(), status: "paid", amount: 30, paid_at: t("09:00") });
  missingCols.add("ready_by"); missingCols.add("handed_by");
  const r = await call(perf, "GET", `/api/shops/${SHOP}/staff-performance`, "owner-token", undefined, { shopId: SHOP });
  assert.equal(r.status, 200);
  assert.equal(r.json.recording, false);
});
