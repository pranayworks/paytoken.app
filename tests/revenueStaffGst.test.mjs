// Revenue dashboard, staff performance and GST maths.
import { test } from "node:test";
import assert from "node:assert/strict";
import { revenueSummary, lastMonths, payState, daysBetween, DEFAULT_COSTS, DEFAULT_PROFIT_TARGET } from "../lib/revenue.js";
import { staffPerformance, shiftMinutes } from "../lib/staffPerf.js";
import { gstInside } from "../lib/gst.js";

const TODAY = "2026-12-28";
const NOW = Date.parse("2026-12-28T12:00:00+05:30");
const shop = (id, o = {}) => ({ id, name: `Shop ${id}`, area: "Madhapur", owner_phone: "9876500000", plan_name: "Chai", plan_amount: 899, billing_cycle: "monthly", paid_until: "2027-01-20", suspended: false, created_at: "2026-11-01T10:00:00Z", ...o });

test("months, days and plan states", () => {
  assert.deepEqual(lastMonths(TODAY, 3), ["2026-10", "2026-11", "2026-12"]);
  assert.deepEqual(lastMonths("2026-02-10", 3), ["2025-12", "2026-01", "2026-02"], "crosses the year");
  assert.equal(daysBetween(TODAY, "2027-01-04"), 7);
  assert.equal(payState(shop("a", { paid_until: "2026-12-27" }), TODAY), "overdue");
  assert.equal(payState(shop("a", { paid_until: "2027-01-04" }), TODAY), "due");
  assert.equal(payState(shop("a", { paid_until: "2027-01-05" }), TODAY), "active");
  assert.equal(payState(shop("a", { suspended: true }), TODAY), "paused");
  assert.equal(payState(shop("a", { paid_until: null }), TODAY), "none");
});

test("revenue and profit vs target: only running plans count; yearly plans count per month; demo skipped", () => {
  const shops = [
    shop("a"), // 899
    shop("b", { plan_amount: 14990, billing_cycle: "yearly" }), // 1249/month
    shop("c", { plan_amount: 2999, paid_until: "2026-12-20" }), // overdue: not counted
    shop("d", { plan_amount: 1499, suspended: true }), // paused
    shop("demo", { plan_amount: 9999 }),
  ];
  const r = revenueSummary({ shops, today: TODAY, now: NOW, skip: ["demo"], settings: {} });
  assert.equal(r.mrr, 899 + 1249);
  assert.equal(r.payingShops, 2);
  assert.equal(r.costs, DEFAULT_COSTS);
  assert.equal(r.target, DEFAULT_PROFIT_TARGET);
  assert.equal(r.profit, 2148 - 5000);
  assert.equal(r.progress, 0, "negative profit shows 0%");
  assert.equal(r.stillNeeded, 100000 - (2148 - 5000));
  assert.equal(r.avgPlan, 1074);
  assert.equal(r.shopsNeeded, Math.ceil(r.stillNeeded / 1074));
  const custom = revenueSummary({ shops, today: TODAY, now: NOW, settings: { monthly_costs: "0", profit_target: "2000" }, skip: ["demo"] });
  assert.equal(custom.costs, 0, "0 costs is allowed");
  assert.equal(custom.stillNeeded, 0);
  assert.equal(custom.progress, 1);
  assert.equal(custom.shopsNeeded, 0);
});

test("money received per month and new paying shops this month", () => {
  const shops = [shop("a"), shop("b"), shop("c")];
  const payments = [
    { shop_id: "a", amount: 899, paid_on: "2026-10-05" },
    { shop_id: "a", amount: 899, paid_on: "2026-11-05" },
    { shop_id: "a", amount: 899, paid_on: "2026-12-05" },
    { shop_id: "b", amount: 1499, paid_on: "2026-12-10" }, // first payment this month → new
    { shop_id: "c", amount: 0, paid_on: "2025-01-01" },     // paid long ago
    { shop_id: "c", amount: 899, paid_on: "2026-12-12" },
    { shop_id: "zz", amount: 500, paid_on: "2026-12-01" },  // shop deleted: not listed as new
  ];
  const r = revenueSummary({ shops, payments, today: TODAY, now: NOW });
  assert.equal(r.months.length, 6);
  assert.deepEqual(r.months.slice(-3), [{ month: "2026-10", amount: 899 }, { month: "2026-11", amount: 899 }, { month: "2026-12", amount: 899 + 1499 + 899 + 500 }]);
  assert.equal(r.receivedThisMonth, 3797);
  assert.deepEqual(r.newPaying.map((s) => s.id), ["b"]);
});

test("shops at risk: overdue, due without AutoPay, not ordering, orders halved; most urgent first", () => {
  const shops = [
    shop("ok"),
    shop("over", { paid_until: "2026-12-25" }),
    shop("due", { paid_until: "2026-12-30" }),
    shop("dueAuto", { paid_until: "2026-12-30", autopay_status: "ACTIVE" }),
    shop("idle"),
    shop("drop"),
    shop("new", { created_at: "2026-12-27T10:00:00Z" }),
    shop("paused", { suspended: true, paid_until: "2026-11-01" }),
  ];
  const ago = (d) => new Date(NOW - d * 86400000).toISOString();
  const usage = [
    { shop_id: "ok", orders_7: 40, orders_prev_7: 42, last_order_at: ago(0) },
    { shop_id: "idle", orders_7: 0, orders_prev_7: 20, last_order_at: ago(5) },
    { shop_id: "drop", orders_7: 9, orders_prev_7: 30, last_order_at: ago(0) },
    { shop_id: "new", orders_7: 0, orders_prev_7: 0, last_order_at: null },
    { shop_id: "dueAuto", orders_7: 30, orders_prev_7: 30, last_order_at: ago(0) },
  ];
  const r = revenueSummary({ shops, usage, today: TODAY, now: NOW });
  const ids = r.atRisk.map((s) => s.id);
  assert.deepEqual(ids, ["over", "due", "drop", "idle"]);
  assert.match(r.atRisk[0].reasons[0].text, /Plan ended 3 days ago/);
  assert.match(r.atRisk[1].reasons[0].text, /Plan ends in 2 days/);
  assert.match(r.atRisk[2].reasons[0].text, /9 this week vs 30 last week/);
  assert.match(r.atRisk[3].reasons[0].text, /No QR orders for 5 days/);
  assert.ok(!ids.includes("new"), "a 1-day-old shop with no orders isn't at risk yet");
  assert.ok(!ids.includes("dueAuto") && !ids.includes("paused") && !ids.includes("ok"));
  // Orders falling from a small base (under 10) is not flagged.
  const small = revenueSummary({ shops: [shop("s")], usage: [{ shop_id: "s", orders_7: 2, orders_prev_7: 8, last_order_at: ago(0) }], today: TODAY, now: NOW });
  assert.equal(small.atRisk.length, 0);
});

test("payments due: overdue (60 days) and due within 7 days, AutoPay skipped unless overdue, total", () => {
  const shops = [
    shop("a", { paid_until: "2027-01-02", plan_amount: 899 }),
    shop("b", { paid_until: "2026-12-20", plan_amount: 1499 }),
    shop("c", { paid_until: "2026-09-01", plan_amount: 899 }), // ended > 60 days ago: not chased here
    shop("d", { paid_until: "2027-01-01", autopay_status: "ACTIVE" }),
    shop("e", { paid_until: "2026-12-26", autopay_status: "ACTIVE", plan_amount: 2999 }), // AutoPay failed: overdue
    shop("f", { paid_until: "2027-01-10" }),
    shop("g", { paid_until: "2026-12-29", plan_amount: 0 }), // free
  ];
  const r = revenueSummary({ shops, today: TODAY, now: NOW });
  assert.deepEqual(r.dues.map((d) => d.id), ["b", "e", "a"]);
  assert.deepEqual(r.dues.map((d) => d.days_left), [-8, -2, 5]);
  assert.equal(r.dueTotal, 1499 + 2999 + 899);
});

test("GST inside the price paid", () => {
  assert.deepEqual(gstInside(105, 5), { taxable: 100, cgst: 2.5, sgst: 2.5, tax: 5, rate: 5 });
  const g = gstInside(15, 5);
  assert.equal(g.taxable, 14.29);
  assert.equal(Math.round((g.taxable + g.cgst + g.sgst) * 100), 1500, "parts add back to the amount paid");
  const odd = gstInside(37, 18);
  assert.equal(Math.round((odd.taxable + odd.cgst + odd.sgst) * 100), 3700);
  assert.deepEqual(gstInside(50, 0), { taxable: 50, cgst: 0, sgst: 0, tax: 0, rate: 0 });
  assert.equal(gstInside(0, 5).tax, 0);
});

test("staff performance: counts, sales, speed, hours on duty and shifts", () => {
  const t = (hhmm) => `2026-12-28T${hhmm}:00+05:30`;
  const people = [{ user_id: "own", name: "Ravi", role: "owner" }, { user_id: "k1", name: "Suresh", role: "kitchen" }, { user_id: "c1", name: "Anil", role: "cashier" }];
  const orders = [
    { id: 1, amount: 30, paid_at: t("09:00"), ready_at: t("09:04"), handed_over_at: t("09:06"), ready_by: "k1", handed_by: "c1" },
    { id: 2, amount: 45, paid_at: t("09:10"), ready_at: t("09:16"), handed_over_at: t("09:20"), ready_by: "k1", handed_by: "c1" },
    { id: 3, amount: 20, paid_at: t("15:00"), ready_at: t("15:02"), handed_over_at: t("15:03"), ready_by: "own", handed_by: "own" },
    { id: 4, amount: 15, paid_at: t("08:00"), ready_at: t("08:03"), handed_over_at: null, ready_by: null, handed_by: null }, // before the report
  ];
  const attendance = [
    { user_id: "k1", in_at: t("08:30"), out_at: t("12:30"), breaks: [{ from: t("10:00"), to: t("10:30") }] },
    { user_id: "c1", in_at: t("08:45"), out_at: null, breaks: [] },
  ];
  const r = staffPerformance({ orders, people, attendance, now: Date.parse(t("12:45")) });
  const by = Object.fromEntries(r.rows.map((x) => [x.user_id, x]));
  assert.equal(r.total, 4);
  assert.equal(r.notRecorded, 1);
  assert.equal(by.k1.readied, 2); assert.equal(by.k1.handed, 0);
  assert.equal(by.k1.avgPrepMin, 5);
  assert.equal(by.k1.minutes, 210, "4h minus 30 min break");
  assert.equal(by.k1.perHour, Math.round((2 / 3.5) * 10) / 10);
  assert.equal(by.c1.handed, 2); assert.equal(by.c1.sales, 75);
  assert.equal(by.c1.minutes, 240, "still on duty: counted until now");
  assert.equal(by.c1.shifts[0].handed, 2);
  assert.equal(by.own.handed, 1); assert.equal(by.own.sales, 20); assert.equal(by.own.minutes, 0); assert.equal(by.own.perHour, null);
  assert.deepEqual(r.rows.map((x) => x.user_id), ["c1", "own", "k1"], "busiest first; ties by name (Anil, Ravi, Suresh)");
  assert.equal(shiftMinutes({ in_at: t("10:00"), out_at: t("09:00") }), 0, "bad times count as 0");
  assert.equal(shiftMinutes({ in_at: t("10:00"), out_at: t("11:00"), breaks: [{ from: t("10:30") }] }), 30, "open break runs to the end");
});
