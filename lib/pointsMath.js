// Reward points arithmetic, shared by the cart (preview) and the server (the real numbers).
export const POINTS_DEFAULT = { per100: 100, redeem: 100, value: 10, days: 90 };
export function pointsRules(shop) {
  const n = (v, d, lo, hi) => { const x = Math.round(Number(v)); return Number.isFinite(x) && x >= lo && x <= hi ? x : d; };
  return {
    on: shop?.points_on === true,
    per100: n(shop?.points_per_100, 100, 1, 1000), // points for every ₹100 paid
    redeem: n(shop?.points_redeem, 100, 10, 100000), // points needed for one reward
    value: n(shop?.points_value, 10, 1, 2000), // ₹ off for one reward
    days: n(shop?.points_days, 90, 7, 730), // points from bills older than this expire
  };
}
// Points one bill earns (on what was actually paid, without the tip).
export const pointsEarned = (paid, rules) => Math.max(0, Math.floor((Math.max(0, Number(paid) || 0) * rules.per100) / 100));
// How many rewards a balance buys for a bill: never more than the bill.
export function pointsUse(balance, bill, rules) {
  const blocks = Math.min(Math.floor(balance / rules.redeem), Math.floor(Math.max(0, bill) / rules.value));
  return { blocks: Math.max(0, blocks), points: Math.max(0, blocks) * rules.redeem, off: Math.max(0, blocks) * rules.value };
}
