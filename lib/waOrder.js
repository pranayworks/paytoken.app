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

// The menu link a WhatsApp customer gets: the short link if the shop has one, else the full one.
export function menuLink(site, shop) {
  const base = clean(site);
  return shop?.slug ? `${base}/${shop.slug}?via=wa` : `${base}/s/${shop?.id}?via=wa`;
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
