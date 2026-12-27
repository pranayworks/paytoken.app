// Features that depend on the shop's plan. Everything else (QR menu in 3 languages, UPI and cash orders,
// tokens and the KOT screen, the daily sales report, money to the shop's bank) is in every plan.
export const FEATURES = {
  options: { label: "Item options (less sugar, no onion…)", where: "Customer menu" },
  print: { label: "Printed order slips", where: "Counter (KOT) screen" },
  wa_summary: { label: "Daily WhatsApp summary", where: "Shop settings" },
  insights: { label: "Busiest-hour and top-item reports", where: "Sales report" },
  tables: { label: "Dine-in tables (table QR, running bill, GST bill, reservations, Call waiter)", where: "Shop QR and KOT screen" },
  schedule: { label: "Order for later or \"on my way\"", where: "Customer menu and KOT screen" },
  staff: { label: "Staff logins (manager, cashier, waiter, kitchen)", where: "Owner dashboard: Staff" },
  stock: { label: "Daily stock count (auto sold out)", where: "Owner dashboard: Menu" },
  wa_order: { label: "Order on WhatsApp (customer types Hi, gets the menu, picks a time)", where: "Token page, Shop settings and KOT screen" },
};
export const FEATURE_KEYS = Object.keys(FEATURES);
export const CORE_FEATURES = [
  "QR menu in Telugu, Hindi and English",
  "Food photos, veg / non-veg filters, spice level",
  "UPI and cash-at-counter orders",
  "Token numbers and counter (KOT) screen",
  "Daily sales report",
  "Closing cash check (catches shortfalls)",
  "Money straight to your bank",
];

// Keeps only real feature keys, in a fixed order.
export const cleanFeatures = (list) => FEATURE_KEYS.filter((k) => Array.isArray(list) && list.includes(k));

// Does this shop have the feature? Shops from before plans had features keep everything.
export const hasFeature = (shop, key) => !shop || !Array.isArray(shop.features) || shop.features.includes(key);

// Choosing a pickup time ("on my way" / "for later"): the schedule feature, or WhatsApp ordering (people order from home).
export const canPickTime = (shop) => hasFeature(shop, "schedule") || hasFeature(shop, "wa_order");
