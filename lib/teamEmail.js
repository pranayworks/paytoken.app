import "server-only";
import { logoImg } from "@/lib/leadEmail";
import { emailConfigured, scriptEmail } from "@/lib/googleScript";

const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

// The email the team gets the moment something happens to a shop's monthly fee.
export function teamEmail({ title, lines, shopId, tone = "info" }) {
  const site = (process.env.NEXT_PUBLIC_SITE_URL || "").replace(/\/+$/, "");
  const color = tone === "bad" ? "#b91c1c" : tone === "ok" ? "#065f46" : "#1e3a8a";
  return `<div style="font-family:Arial,sans-serif;max-width:640px;margin:auto"><div style="background:#E8344F;padding:14px 16px;border-radius:10px 10px 0 0">${logoImg()}</div>
    <h2 style="margin:12px 0;color:${color}">${esc(title)}</h2>
    ${lines.map((l) => `<p style="margin:6px 0;font-size:15px">${esc(l)}</p>`).join("")}
    <p><a href="${esc(site)}/admin/clients?pay=${esc(shopId)}" style="display:inline-block;background:#CC1F3C;color:#fff;text-decoration:none;font-weight:700;padding:10px 16px;border-radius:8px">Open this client</a></p></div>`;
}

// Sends it through Resend if set up (RESEND_API_KEY + LEAD_NOTIFY_EMAIL), otherwise from your own Gmail through
// the Google Sheet's script (GOOGLE_SCRIPT_URL + GOOGLE_SCRIPT_SECRET). Never throws.
export async function sendTeamEmail({ subject, html, key }) {
  // Your Gmail first (direct, or through the Google Sheet script); Resend only as a backup.
  if (emailConfigured() && (await scriptEmail("team", subject, html)).ok === true) return true;
  if (!process.env.RESEND_API_KEY || !process.env.LEAD_NOTIFY_EMAIL) return false;
  try {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}`, "Content-Type": "application/json", ...(key ? { "Idempotency-Key": key } : {}) },
      body: JSON.stringify({ from: process.env.LEAD_FROM_EMAIL || "Paytoken <onboarding@resend.dev>", to: [process.env.LEAD_NOTIFY_EMAIL], subject, html }),
      signal: AbortSignal.timeout(6000),
    });
    return res.ok;
  } catch { return false; }
}
