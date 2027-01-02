import "server-only";
import { emailConfigured, scriptEmail } from "@/lib/googleScript";
import { ownerWhatsApp } from "@/lib/ownerWa";
import { staffPush } from "@/lib/orderAlert";

// Tells the SHOP OWNER (not only the Paytoken team) when their online payments stop or start again:
// an email to the owner, a notification on the owner's and staff phones that turned on order alerts,
// and a WhatsApp message if the owner turned WhatsApp alerts on. Never throws, never blocks payments.
// Sent from Paytoken itself, about the owner's own shop, only when the state really changes.

// Owner-friendly reason + what to do, for each kind of stop. "cashfree" (Cashfree not answering) usually
// clears in minutes on its own, so the owner isn't alarmed for it (the team still gets an email).
const WHY = {
  keys: { why: "Cashfree didn't accept your saved keys (they may have been changed in Cashfree).", todo: "Open Paytoken → Settings → Online payments and paste your LIVE keys again." },
  account: { why: "Cashfree has stopped payments on your Cashfree account (KYC pending, account not live, or a hold).", todo: "Log in to Cashfree or call Cashfree support and ask why payments are stopped. Paytoken can't change this." },
  whitelist: { why: "Cashfree is blocking payments from the Paytoken website.", todo: "In Cashfree → Developers → Whitelisting, add the website paytoken-app.vercel.app." },
  upi: { why: "UPI is not switched on in your Cashfree account.", todo: "Ask Cashfree support to enable UPI (Payment methods) on your account." },
};
export const ownerAlertFor = (issue) => WHY[issue] || null;

const site = () => (process.env.NEXT_PUBLIC_SITE_URL || "https://paytoken-app.vercel.app").replace(/\/+$/, "");
const esc = (s) => String(s || "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

async function ownerEmail(db, shopId) {
  try {
    const { data: shop } = await db.from("shops").select("owner_id").eq("id", shopId).maybeSingle();
    if (!shop?.owner_id) return "";
    const { data: u } = await db.auth.admin.getUserById(shop.owner_id);
    return u?.user?.email || "";
  } catch { return ""; }
}

// state: "down" | "up". Returns { email, push, whatsapp } (what was tried), for logs and tests.
export async function ownerPaymentsAlert(db, shopId, shopName, state, issue = "") {
  const out = { email: false, push: 0, whatsapp: false };
  const name = shopName || "your shop";
  const w = state === "down" ? WHY[issue] : null;
  if (state === "down" && !w) return out; // a short Cashfree hiccup: no alarm for the owner
  const link = `${site()}/dashboard/${shopId}/settings#online-payments`;
  const title = state === "down" ? `⚠️ Online payments stopped at ${name}` : `✅ Online payments working again at ${name}`;
  const short = state === "down"
    ? `${w.why} Customers can still order and pay cash at the counter. What to do: ${w.todo}`
    : "Customers can pay by UPI again. Nothing to do.";
  try {
    out.push = await staffPush(db, shopId, { title, body: short.slice(0, 180), url: `/dashboard/${shopId}/settings#online-payments`, tag: `gw-${shopId}` });
  } catch { /* phones are a bonus */ }
  try {
    const r = await ownerWhatsApp(db, shopId, `${title}. ${short}`);
    out.whatsapp = !!r?.sent;
  } catch { /* WhatsApp is a bonus */ }
  try {
    const to = emailConfigured() ? await ownerEmail(db, shopId) : "";
    if (to) {
      await scriptEmail(to, title, `<div style="font-family:Arial,sans-serif;font-size:15px;max-width:560px">
        <h2 style="margin:0 0 8px">${esc(title)}</h2>
        ${state === "down" ? `<p><b>Why:</b> ${esc(w.why)}</p>
        <p><b>Your shop keeps working:</b> customers can still order on the QR menu and pay cash at the counter.</p>
        <p><b>What to do:</b> ${esc(w.todo)}</p>
        <p>Paytoken checks again every 10 minutes and turns UPI back on by itself as soon as Cashfree accepts payments.</p>`
        : `<p>Cashfree is accepting payments again. Customers can pay by UPI. Nothing to do.</p>`}
        <p><a href="${link}" style="background:#CC1F3C;color:#fff;text-decoration:none;font-weight:700;padding:9px 14px;border-radius:8px">Open Online payments</a></p>
        <p style="color:#666;font-size:13px">Need help? Reply in Paytoken → Help, and the Paytoken team will call you.</p></div>`);
      out.email = true;
    }
  } catch { /* the team email still goes */ }
  return out;
}
