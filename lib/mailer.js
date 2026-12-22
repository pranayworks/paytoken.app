import "server-only";
import nodemailer from "nodemailer";

// Email from your own Gmail, straight through Gmail's mail server (no Google Sheet script needed).
// Vercel settings: GMAIL_USER = your Gmail address, GMAIL_APP_PASSWORD = a 16-letter Google "App password"
// (Google Account → Security → 2-Step Verification → App passwords). TEAM_EMAIL = where team alerts go (default: GMAIL_USER).
export const gmailConfigured = () => !!(process.env.GMAIL_USER && process.env.GMAIL_APP_PASSWORD);
export const teamAddress = () => (process.env.TEAM_EMAIL || process.env.LEAD_NOTIFY_EMAIL || process.env.GMAIL_USER || "").trim();

let transport = null, transportKey = "";
const mailer = () => {
  const key = `${process.env.GMAIL_USER}|${process.env.GMAIL_APP_PASSWORD}|${process.env.SMTP_HOST}`;
  if (transport && key === transportKey) return transport;
  transportKey = key;
  return (transport = nodemailer.createTransport({
  host: process.env.SMTP_HOST || "smtp.gmail.com", port: Number(process.env.SMTP_PORT || 465), secure: (process.env.SMTP_PORT || "465") === "465",
  auth: { user: process.env.GMAIL_USER, pass: String(process.env.GMAIL_APP_PASSWORD || "").replace(/\s+/g, "") },
  connectionTimeout: 10000, greetingTimeout: 10000, socketTimeout: 15000,
  }));
};

// to: an address, or "team". Never throws. → { ok, error? }
export async function gmailSend(to, subject, html, attachments) {
  if (!gmailConfigured()) return { ok: false, error: "not configured" };
  const address = to === "team" ? teamAddress() : to;
  if (!address) return { ok: false, error: "no address" };
  try {
    await mailer().sendMail({ from: `Paytoken <${process.env.GMAIL_USER}>`, to: address, subject, html, ...(attachments ? { attachments } : {}) });
    return { ok: true, via: "gmail" };
  } catch (e) {
    transport = null;
    const m = String(e?.message || e);
    return { ok: false, error: /535|Username and Password not accepted|BadCredentials/i.test(m) ? "Gmail refused the app password" : m.slice(0, 160) };
  }
}
