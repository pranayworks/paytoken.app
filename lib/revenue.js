// Team revenue dashboard: monthly revenue and profit against the target, new paying shops, shops at risk,
// and who owes a payment. Pure functions (no database), so they can be tested.

export const DEFAULT_COSTS = 5000; // ₹ a month (founder's figure, Dec 2026); editable on the page
export const DEFAULT_PROFIT_TARGET = 100000; // ₹ a month

const DAY = 86400000;
const toDay = (s) => Date.parse(`${s}T12:00:00Z`);
export const daysBetween = (from, to) => Math.round((toDay(to) - toDay(from)) / DAY); // whole days from → to
const monthly = (amount, cycle) => Math.round((Number(amount) || 0) / (cycle === "yearly" ? 12 : 1));
const ym = (d) => String(d || "").slice(0, 7);

// The last n months as "YYYY-MM", oldest first, ending with the month of `today`.
export function lastMonths(today, n = 6) {
  const y = +today.slice(0, 4), m = +today.slice(5, 7);
  return Array.from({ length: n }, (_, i) => {
    const d = new Date(Date.UTC(y, m - 1 - (n - 1 - i), 1));
    return d.toISOString().slice(0, 7);
  });
}

// One shop's state: paused, no plan, overdue (plan ended), due (ends within 7 days) or active.
export function payState(shop, today) {
  if (shop.suspended) return "paused";
  if (!shop.paid_until) return "none";
  const left = daysBetween(today, shop.paid_until);
  if (left < 0) return "overdue";
  return left <= 7 ? "due" : "active";
}

/**
 * shops:    [{ id, name, area, owner_phone, plan_name, plan_amount, billing_cycle, paid_until, suspended, created_at, autopay_status }]
 * payments: [{ shop_id, amount, paid_on }]            (all time is fine; only the last 6 months are charted)
 * usage:    [{ shop_id, orders_7, orders_prev_7, last_order_at }]
 * settings: { monthly_costs, profit_target }          (strings from admin_settings)
 */
export function revenueSummary({ shops = [], payments = [], usage = [], settings = {}, today, now = Date.now(), skip = [] }) {
  const list = shops.filter((s) => !skip.includes(s.id));
  const use = Object.fromEntries(usage.map((u) => [u.shop_id, u]));
  const costs = settings.monthly_costs !== undefined && settings.monthly_costs !== "" ? Number(settings.monthly_costs) : DEFAULT_COSTS;
  const target = settings.profit_target !== undefined && settings.profit_target !== "" ? Number(settings.profit_target) : DEFAULT_PROFIT_TARGET;

  // Paying = plan still running (active or due soon). Overdue shops don't count until they pay.
  const paying = list.filter((s) => ["active", "due"].includes(payState(s, today)) && Number(s.plan_amount) > 0);
  const mrr = paying.reduce((n, s) => n + monthly(s.plan_amount, s.billing_cycle), 0);
  const profit = mrr - costs;
  const avgPlan = paying.length ? Math.round(mrr / paying.length) : 0;
  const stillNeeded = Math.max(0, target - profit);
  const shopsNeeded = stillNeeded > 0 && avgPlan > 0 ? Math.ceil(stillNeeded / avgPlan) : 0;

  // Money received per month (last 6 months), and this month.
  const months = lastMonths(today, 6);
  const byMonth = Object.fromEntries(months.map((m) => [m, 0]));
  for (const p of payments) if (byMonth[ym(p.paid_on)] !== undefined) byMonth[ym(p.paid_on)] += Number(p.amount) || 0;
  const thisMonth = ym(today);

  // New paying shops this month = first ever payment is this month.
  const first = {};
  for (const p of payments) if (!first[p.shop_id] || p.paid_on < first[p.shop_id]) first[p.shop_id] = p.paid_on;
  const names = Object.fromEntries(list.map((s) => [s.id, s.name]));
  const newPaying = Object.entries(first).filter(([id, d]) => ym(d) === thisMonth && names[id]).map(([id, d]) => ({ id, name: names[id], first_paid_on: d }))
    .sort((a, b) => a.first_paid_on.localeCompare(b.first_paid_on));
  const newSignups = list.filter((s) => ym(s.created_at) === thisMonth).length;

  // Shops at risk: plan ended, ends within 7 days without AutoPay, no QR orders for 3+ days, or orders halved.
  const atRisk = [];
  for (const s of list) {
    if (s.suspended) continue;
    const reasons = [];
    const st = payState(s, today);
    const left = s.paid_until ? daysBetween(today, s.paid_until) : null;
    if (st === "overdue") reasons.push({ kind: "overdue", text: `Plan ended ${-left} day${-left === 1 ? "" : "s"} ago` });
    else if (st === "due" && s.autopay_status !== "ACTIVE") reasons.push({ kind: "due", text: left === 0 ? "Plan ends today" : `Plan ends in ${left} day${left === 1 ? "" : "s"}` });
    const u = use[s.id];
    if (u) {
      const idle = u.last_order_at ? Math.floor((now - Date.parse(u.last_order_at)) / DAY) : null;
      const age = s.created_at ? (now - Date.parse(s.created_at)) / DAY : 0;
      if (idle === null ? age >= 3 : idle >= 3) reasons.push({ kind: "idle", text: idle === null ? "No QR orders yet" : `No QR orders for ${idle} days` });
      else if ((u.orders_prev_7 || 0) >= 10 && (u.orders_7 || 0) < (u.orders_prev_7 || 0) / 2) {
        reasons.push({ kind: "dropping", text: `Orders down: ${u.orders_7} this week vs ${u.orders_prev_7} last week` });
      }
    }
    if (reasons.length) atRisk.push({ id: s.id, name: s.name, area: s.area || "", owner_phone: s.owner_phone || "", value: monthly(s.plan_amount, s.billing_cycle), reasons });
  }
  const weight = { overdue: 0, due: 1, dropping: 2, idle: 3 };
  atRisk.sort((a, b) => Math.min(...a.reasons.map((r) => weight[r.kind])) - Math.min(...b.reasons.map((r) => weight[r.kind])) || b.value - a.value);

  // Who owes: plan ended (last 60 days) or ends within 7 days, most urgent first. AutoPay shops that aren't overdue are skipped.
  const dues = list
    .filter((s) => !s.suspended && s.paid_until && Number(s.plan_amount) > 0)
    .map((s) => ({ s, left: daysBetween(today, s.paid_until) }))
    .filter(({ s, left }) => left <= 7 && left >= -60 && !(s.autopay_status === "ACTIVE" && left >= 0))
    .sort((a, b) => a.left - b.left)
    .map(({ s, left }) => ({ id: s.id, name: s.name, area: s.area || "", owner_phone: s.owner_phone || "", plan_name: s.plan_name || "", plan_amount: Number(s.plan_amount), billing_cycle: s.billing_cycle || "monthly", paid_until: s.paid_until, days_left: left }));
  const dueTotal = dues.reduce((n, d) => n + d.plan_amount, 0);

  return {
    today,
    mrr, costs, profit, target, stillNeeded, avgPlan, shopsNeeded,
    progress: target > 0 ? Math.max(0, Math.min(1, profit / target)) : 0,
    payingShops: paying.length,
    receivedThisMonth: byMonth[thisMonth] || 0,
    months: months.map((m) => ({ month: m, amount: byMonth[m] })),
    newPaying, newSignups,
    atRisk, dues, dueTotal,
  };
}
