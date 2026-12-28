// Order on WhatsApp (plan feature "wa_order"). Safe on the server and in the browser.
//
// Two ways it works:
// - The shop's own WhatsApp (shops.wa_order_phone): the token page links to it with "Hi" typed in, and the owner
//   sets a WhatsApp Business away message ("Always send") with the menu link, so every customer gets it.
// - Paytoken's own WhatsApp number (when WHATSAPP_ORDER_NUMBER and the Cloud API are set up): the link carries a
//   shop code, and /api/whatsapp/webhook replies to every "Hi" with that shop's menu link by itself.

export const MOBILE = /^[6-9]\d{9}$/;

// A short code for the shop inside the WhatsApp message: the first 8 characters of its id.
export const shopCode = (shopId) => `PT-${String(shopId || "").slice(0, 8).toUpperCase()}`;

// The 8 hex characters of a shop code found in a message, or null.
export function parseShopCode(text) {
  const m = String(text || "").match(/\bPT-([0-9a-f]{8})\b/i);
  return m ? m[1].toLowerCase() : null;
}

// The id range that starts with those 8 characters (uuids compare as text in this layout).
export const codeRange = (hex8) => [`${hex8}-0000-0000-0000-000000000000`, `${hex8}-ffff-ffff-ffff-ffffffffffff`];

const clean = (s) => String(s || "").replace(/\/+$/, "");

// The menu link a WhatsApp customer gets: the shop's short name if it has one (/ravi-tea?via=wa),
// else the short code link (/m/abcd1234, which always opens in WhatsApp mode).
export function menuLink(site, shop) {
  const base = clean(site);
  return shop?.slug ? `${base}/${shop.slug}?via=wa` : `${base}/m/${String(shop?.id || "").slice(0, 8).toLowerCase()}`;
}

// The "Next time, order on WhatsApp" link on the token page. Empty when neither way is set up.
export function waOrderLink({ shopId, shopName, shopPhone, botNumber }) {
  if (MOBILE.test(shopPhone || "")) return `https://wa.me/91${shopPhone}?text=${encodeURIComponent("Hi")}`;
  const bot = String(botNumber || "").replace(/\D/g, "");
  if (bot.length >= 10 && shopId) {
    const name = String(shopName || "").replace(/[\r\n]+/g, " ").trim().slice(0, 60);
    return `https://wa.me/${bot}?text=${encodeURIComponent(`Hi ${name} (${shopCode(shopId)})`.replace(/\s+/g, " "))}`;
  }
  return "";
}

// The away / greeting message the owner pastes into WhatsApp Business. Kept short: the app limits its length.
export const autoReplyText = (link) => `Order here 👉 ${link}\nPick time, pay UPI, get token 🙏`;

// The reply Paytoken's WhatsApp number sends.
export function botReply(shopName, link) {
  return `☕ ${shopName}\nOrder here 👉 ${link}\n\nPick when you'll come, pay by UPI and get your token. Your order will be ready when you arrive.`;
}
export const botUnknown = "Hi! To order, open the shop's menu once by scanning its Paytoken QR, or tap \"Order on WhatsApp\" on your token. After that, just send Hi here.";

// ---------- Today's special (owner sends it to his WhatsApp broadcast list) ----------
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const MAX_SPECIALS = 3;

// The menu link with the specials shown first: ...?via=wa&sp=<id>,<id>
export function specialLink(site, shop, ids) {
  const ok = (ids || []).filter((id) => UUID.test(String(id))).slice(0, MAX_SPECIALS);
  const base = menuLink(site, shop);
  return ok.length ? `${base}${base.includes("?") ? "&" : "?"}sp=${ok.join(",")}` : base;
}

// Item ids from the ?sp= part of a menu link (at most 3, only real ids).
export const parseSpecials = (sp) => String(sp || "").split(",").map((s) => s.trim()).filter((s) => UUID.test(s)).slice(0, MAX_SPECIALS);

const SPECIAL_WORDS = {
  en: { head: (shop) => `☕ Today's special at ${shop}`, order: "Order on WhatsApp, pick your time, and it's ready when you arrive 👇" },
  te: { head: (shop) => `☕ ఈరోజు ${shop} స్పెషల్`, order: "ఆర్డర్ చేసి, మీరు వచ్చే టైమ్ ఎంచుకోండి. మీరు వచ్చేసరికి రెడీ 👇" },
  hi: { head: (shop) => `☕ आज ${shop} का स्पेशल`, order: "ऑर्डर करें, आने का समय चुनें, आपके आते ही तैयार 👇" },
};
const rs = (n) => `₹${Number(n) % 1 === 0 ? Number(n) : Number(n).toFixed(2)}`;

export function specialText({ shopName, items, note, link, lang = "en" }) {
  const w = SPECIAL_WORDS[lang] || SPECIAL_WORDS.en;
  const list = (items || []).slice(0, MAX_SPECIALS).map((i) => `• ${i.name} – ${rs(i.price)}`).join("\n");
  const extra = String(note || "").replace(/\s+/g, " ").trim().slice(0, 120);
  return [w.head(String(shopName || "").trim()), list, extra, `${w.order}\n${link}`].filter(Boolean).join("\n\n");
}

// ---------- Quick replies for WhatsApp Business (owner types "/menu" etc.) ----------
// hours: { opens_at, closes_at, closed_days }; hoursLine: already-formatted text; mapsLink optional.
export function quickReplies({ link, hoursLine, mapsLink }) {
  const list = [
    { key: "menu", label: "Menu link", text: `Order here 👉 ${link}\nPick your time, pay by UPI, get your token 🙏` },
    { key: "hours", label: "Opening hours", text: `🕒 Shop timings: ${hoursLine}\nOrder here 👉 ${link}` },
    { key: "ready", label: "Order ready", text: "✅ Your order is ready. Please show your token at the counter 🙏" },
    { key: "late", label: "Small delay", text: "🙏 Sorry, a little rush right now. Your order will be ready in 5 minutes." },
  ];
  if (mapsLink) list.splice(2, 0, { key: "where", label: "Shop location", text: `📍 Find us here: ${mapsLink}` });
  return list;
}
export const mapsLinkFor = (shop) =>
  Number.isFinite(Number(shop?.geo_lat)) && Number.isFinite(Number(shop?.geo_lng)) && shop?.geo_lat != null && shop?.geo_lng != null
    ? `https://maps.google.com/?q=${Number(shop.geo_lat)},${Number(shop.geo_lng)}`
    : "";

// ---------- WhatsApp tap menu (Paytoken's number, Cloud API "list" message) ----------
// India date as YYYY-MM-DD.
export const indiaDate = (d = new Date()) => new Date(d.getTime() + 5.5 * 3600000).toISOString().slice(0, 10);

// Today's special saved by the owner, only if it was saved today: { ids, note } or null.
export function specialToday(saved, now = new Date()) {
  if (!saved || typeof saved !== "object" || saved.at !== indiaDate(now)) return null;
  const ids = parseSpecials(Array.isArray(saved.ids) ? saved.ids.join(",") : "");
  return ids.length ? { ids, note: String(saved.note || "").slice(0, 120) } : null;
}

const cut = (s, n) => { const t = String(s || "").replace(/\s+/g, " ").trim(); return t.length > n ? `${t.slice(0, n - 1)}…` : t; };

// The list the customer taps after "Hi". WhatsApp limits: header 60, button 20, row title 24, description 72.
export function botMenu(shopName, { special = false, where = false, call = false } = {}) {
  const rows = [
    { id: "order", title: "🍵 Order now", description: "Open the menu, pick your time, pay by UPI" },
    special && { id: "special", title: "⭐ Today's special", description: "Today's special items" },
    { id: "hours", title: "🕒 Timings", description: "When the shop is open" },
    where && { id: "where", title: "📍 Location", description: "Directions to the shop" },
    call && { id: "call", title: "📞 Talk to the shop", description: "Call or chat with the shop" },
  ].filter(Boolean);
  return {
    type: "list",
    header: { type: "text", text: cut(`☕ ${shopName}`, 60) },
    body: { text: "Hi! What would you like?\nమీకు ఏం కావాలి? ఒకటి ఎంచుకోండి 👇" },
    footer: { text: "by Paytoken" },
    action: { button: "See options", sections: [{ title: "Options", rows }] },
  };
}
