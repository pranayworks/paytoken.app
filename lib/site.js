// Paytoken website settings.
export const BRAND = "Paytoken";
// The live demo shop. By default it's the shop whose short link is "demo-tea-stall" (set in Clients),
// so no shop ID needs to be copied. NEXT_PUBLIC_DEMO_SHOP_ID still works if you prefer it.
// The demo-tea-stall shop was deleted; "paytoken demo test 1" is the demo now. Keep it in Test mode.
export const DEMO_SHOP_ID = process.env.NEXT_PUBLIC_DEMO_SHOP_ID || "056b05f0-03c9-4c42-8db6-063f7ec8f592";
export const DEMO_PATH = `/s/${DEMO_SHOP_ID}`;

// Your sales WhatsApp number with country code, digits only, e.g. 919876543210.
// Set NEXT_PUBLIC_SALES_WHATSAPP in Vercel; the WhatsApp buttons stay hidden until then.
export const SALES_WHATSAPP = (process.env.NEXT_PUBLIC_SALES_WHATSAPP || "").replace(/\D/g, "");
export const whatsappSalesLink = (text) =>
  SALES_WHATSAPP ? `https://wa.me/${SALES_WHATSAPP}?text=${encodeURIComponent(text)}` : "";

// Business details shown in the footer and legal pages. Set these in Vercel
// (NEXT_PUBLIC_COMPANY_*). Anything left empty is simply not shown.
export const COMPANY = {
  name: process.env.NEXT_PUBLIC_COMPANY_NAME || "Paytoken",
  address: process.env.NEXT_PUBLIC_COMPANY_ADDRESS || "",
  city: process.env.NEXT_PUBLIC_COMPANY_CITY || "Hyderabad, Telangana",
  email: process.env.NEXT_PUBLIC_COMPANY_EMAIL || "",
  phone: (process.env.NEXT_PUBLIC_COMPANY_PHONE || "").replace(/[^\d+]/g, ""),
  instagram: process.env.NEXT_PUBLIC_INSTAGRAM_URL === "off" ? "" : process.env.NEXT_PUBLIC_INSTAGRAM_URL || "https://www.instagram.com/paytoken.app",
  youtube: process.env.NEXT_PUBLIC_YOUTUBE_URL || "",
  site: (process.env.NEXT_PUBLIC_SITE_URL || "https://paytoken-app.vercel.app").replace(/\/+$/, ""),
};

// Person who answers privacy and other complaints (Grievance Officer), shown on the legal pages.
// Set NEXT_PUBLIC_GRIEVANCE_OFFICER (name) and optionally NEXT_PUBLIC_GRIEVANCE_EMAIL in Vercel.
export const GRIEVANCE = {
  name: process.env.NEXT_PUBLIC_GRIEVANCE_OFFICER || "",
  email: process.env.NEXT_PUBLIC_GRIEVANCE_EMAIL || COMPANY.email,
  phone: COMPANY.phone,
};
export const LEGAL_UPDATED = "25 December 2026";

// Paytoken's Instagram, printed on every shop's QR poster ("Follow us on Instagram").
// Change it with NEXT_PUBLIC_INSTAGRAM_URL in Vercel; set it to "off" to hide it from the posters.
const IG_URL = (process.env.NEXT_PUBLIC_INSTAGRAM_URL || "https://www.instagram.com/paytoken.app").trim();
export const INSTAGRAM = IG_URL === "off" ? null : { url: IG_URL, handle: "@" + (IG_URL.replace(/\/+$/, "").split("/").pop() || "paytoken.app").replace(/^@/, "") };

// A shop's Instagram: "@ravi.tea", "ravi.tea" or "https://instagram.com/ravi.tea/" → "ravi.tea" (or "" if it isn't a handle).
export function igHandle(v) {
  const s = String(v || "").trim().replace(/^(https?:\/\/)?(www\.)?instagram\.com\//i, "").replace(/[/?#].*$/, "").replace(/^@/, "");
  return /^[A-Za-z0-9._]{1,30}$/.test(s) ? s : "";
}
