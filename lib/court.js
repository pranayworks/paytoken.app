// Food court helpers shared by the court page and its pay screen.
export const runKey = (slug) => `pt_court_run_${slug}`;

// How a shop can be paid right now: "upi" (its own online payments), "cash" (at its counter), or null (closed).
export function payWay(m) {
  if (!m?.shop) return null;
  const s = m.shop;
  if ((m.hours && m.hours.open === false) || !s.accepting_orders || s.suspended) return null;
  const online = ["cashfree", "phonepe", "test"].includes(s.payment_mode) && !s.online_pay_down && s.upi_paused !== true;
  if (online) return "upi";
  return s.allow_cash ? "cash" : null;
}
