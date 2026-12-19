import { cleanFeatures } from "./features.js";

// Subscription plans. The real list (names, prices, features) lives in the database and is edited
// in the admin panel (Plans & pricing). DEFAULT_PLANS is only used until that database update is run.

export const DEFAULT_PLANS = [
  { key: "chai", name: "Chai", tagline: "For tea stalls and juice shops", monthly_price: 2000, yearly_price: null, setup_fee: null,
    features: ["QR menu in Telugu, Hindi and English", "Food photos, veg / non-veg filters, spice level", "UPI and cash-at-counter orders", "Token numbers and counter (KOT) screen", "Daily sales report", "Closing cash check (catches shortfalls)", "Money straight to your bank"],
    badge: "", highlight: false, show_on_website: true, active: true, sort: 1, unlocks: [] },
  { key: "busy", name: "Busy shop", tagline: "For tiffin centres, bakeries and fast food", monthly_price: 3800, yearly_price: null, setup_fee: null,
    features: ["Everything in Chai", "Item options (less sugar, no onion…)", "Printed KOT slips (thermal printer, auto-print)", "Daily WhatsApp summary", "Busiest-hour and top-item reports", "Order for later or \"on my way\"", "Daily stock count"],
    badge: "Most popular", highlight: true, show_on_website: true, active: true, sort: 2, unlocks: ["options", "print", "wa_summary", "insights", "schedule", "stock"] },
  { key: "pro", name: "Pro", tagline: "For restaurants with tables and staff", monthly_price: 4599, yearly_price: null, setup_fee: null,
    features: ["Everything in Busy shop", "Dine-in tables: table QR, running bill, call waiter", "Guests pay the bill from the table QR (bank-confirmed)", "GST bills on thermal printer", "Table reservations", "Staff logins (manager, cashier, waiter, kitchen)"],
    badge: "For restaurants", highlight: false, show_on_website: true, active: true, sort: 3, unlocks: ["options", "print", "wa_summary", "insights", "schedule", "stock", "tables", "staff"] },
  { key: "founding", name: "Founding shop", tagline: "Special price for our first 10 shops", monthly_price: 299, yearly_price: null, setup_fee: null,
    features: ["Everything in Pro", "Price locked for life", "First month free"],
    badge: "First 10 shops", highlight: false, show_on_website: false, active: true, sort: 4, unlocks: ["options", "print", "wa_summary", "insights", "schedule", "stock", "tables", "staff"] },
];

export const CYCLES = { monthly: { label: "Monthly", months: 1, per: "month" }, yearly: { label: "Yearly", months: 12, per: "year" } };
export const PAYMENT_KINDS = { plan: "Plan", setup: "Setup fee", other: "Other" };

const hasPrice = (v) => v !== null && v !== undefined && v !== "";

// "Chai · Monthly": the name saved on a client's plan.
export const planTitle = (plan, cycle) => `${plan?.name || "Custom"} · ${CYCLES[cycle]?.label || "Monthly"}`;
// Price for the cycle, or null when the plan has no price set yet.
export const planPrice = (plan, cycle) => {
  if (!plan) return null;
  const v = cycle === "yearly" ? plan.yearly_price : plan.monthly_price;
  return hasPrice(v) ? Number(v) : null;
};
// The plan a saved name like "Busy shop · Yearly" belongs to.
export const planOf = (name = "", plans = []) => {
  const n = String(name).toLowerCase();
  return [...plans].sort((a, b) => b.name.length - a.name.length).find((p) => n.startsWith(p.name.toLowerCase())) || null;
};
// What a shop is worth per month, whatever its cycle (yearly ÷ 12), for income totals.
export const monthlyValue = (amount, cycle) => Math.round((Number(amount) || 0) / (cycle === "yearly" ? 12 : 1));
// "2 months free" when the yearly price is lower than 12 monthly payments.
export function yearlySaving(plan) {
  const m = planPrice(plan, "monthly"), y = planPrice(plan, "yearly");
  if (!m || !y || y >= m * 12) return null;
  const amount = m * 12 - y;
  const months = Math.round(amount / m);
  return { amount, months, text: months >= 1 ? `${months} month${months === 1 ? "" : "s"} free` : `Save ₹${amount.toLocaleString("en-IN")}` };
}

// Checks and tidies a plan sent from the admin panel. Returns { plan } or { error }.
export function cleanPlan(b = {}) {
  const text = (v, max) => String(v ?? "").replace(/[\u0000-\u001f<>]/g, " ").replace(/\s+/g, " ").trim().slice(0, max);
  const price = (v, max) => {
    if (!hasPrice(v)) return { v: null };
    const n = Number(v);
    return Number.isInteger(n) && n >= 0 && n <= max ? { v: n } : { error: true };
  };
  const name = text(b.name, 40);
  if (name.length < 2) return { error: "Give the plan a name" };
  const key = text(b.key || name, 40).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40);
  if (!/^[a-z0-9][a-z0-9-]{0,39}$/.test(key)) return { error: "Invalid plan name" };
  const m = price(b.monthly_price, 1000000), y = price(b.yearly_price, 10000000), s = price(b.setup_fee, 1000000);
  if (m.error || y.error || s.error) return { error: "Prices must be whole rupees (or left empty)" };
  const features = (Array.isArray(b.features) ? b.features : String(b.features || "").split("\n")).map((f) => text(f, 120)).filter(Boolean).slice(0, 15);
  return {
    plan: {
      key, name, tagline: text(b.tagline, 100), monthly_price: m.v, yearly_price: y.v, setup_fee: s.v, features,
      badge: text(b.badge, 30), highlight: !!b.highlight, show_on_website: b.show_on_website !== false, sort: Number.isInteger(b.sort) ? b.sort : 0,
      unlocks: cleanFeatures(b.unlocks),
    },
  };
}
