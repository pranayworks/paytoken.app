import "server-only";
import { niceDate } from "@/lib/renewal";

const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const site = () => (process.env.NEXT_PUBLIC_SITE_URL || "https://paytoken-app.vercel.app").replace(/\/+$/, "");

// The plan emails a shop owner gets: "due" (3 days before), "ended" (the day after it ends), "paused" (switched off).
// English with a Telugu line, and a button to the dashboard, where "Pay now" is.
export function planEmail(shop, stage) {
  const amount = shop.plan_amount ? `₹${Number(shop.plan_amount).toLocaleString("en-IN")}` : "your plan amount";
  const date = niceDate(shop.paid_until);
  const link = `${site()}/dashboard/${shop.id}`;
  const t = {
    due: {
      subject: `🔔 Your Paytoken plan renews on ${date}`,
      en: `Your Paytoken plan for <b>${esc(shop.name)}</b> renews on <b>${esc(date)}</b>. Pay <b>${amount}</b> now so your QR orders keep running without a break.`,
      te: `మీ Paytoken ప్లాన్ ${esc(date)}న రెన్యూ అవుతుంది. QR ఆర్డర్లు ఆగకుండా ఉండాలంటే ఇప్పుడే ${amount} చెల్లించండి.`,
    },
    ended: {
      subject: `⚠️ Your Paytoken plan ended on ${date}`,
      en: `Your Paytoken plan for <b>${esc(shop.name)}</b> ended on <b>${esc(date)}</b>. Please pay <b>${amount}</b> within a few days, or QR orders will be paused.`,
      te: `మీ Paytoken ప్లాన్ ${esc(date)}న ముగిసింది. కొన్ని రోజుల్లో ${amount} చెల్లించండి, లేకపోతే QR ఆర్డర్లు ఆగిపోతాయి.`,
    },
    paused: {
      subject: `⏸️ QR orders paused at ${shop.name}`,
      en: `Your Paytoken plan for <b>${esc(shop.name)}</b> wasn't paid, so QR orders are paused. Pay <b>${amount}</b> and they switch back on straight away. Your menu and data are safe.`,
      te: `మీ Paytoken ప్లాన్ చెల్లించలేదు, అందుకే QR ఆర్డర్లు ఆగిపోయాయి. ${amount} చెల్లిస్తే వెంటనే మళ్ళీ మొదలవుతాయి. మీ మెనూ, డేటా సురక్షితం.`,
    },
  }[stage];
  const html = `<div style="font-family:Arial,sans-serif;max-width:560px;margin:auto;font-size:15px;line-height:1.5">
    <div style="background:#E8344F;color:#fff;padding:14px 16px;border-radius:10px 10px 0 0;font-weight:800;font-size:18px">Paytoken</div>
    <div style="padding:16px;border:1px solid #eee;border-top:0;border-radius:0 0 10px 10px">
      <p>${t.en}</p><p style="color:#555">${t.te}</p>
      <p><a href="${link}" style="display:inline-block;background:#CC1F3C;color:#fff;text-decoration:none;font-weight:700;padding:12px 18px;border-radius:8px">Pay ${amount} now</a></p>
      <p style="color:#777;font-size:13px">Open the link, log in, and tap "Pay now". It takes a minute by UPI.</p>
    </div></div>`;
  return { subject: t.subject, html };
}
