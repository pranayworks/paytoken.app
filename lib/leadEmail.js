import "server-only";
import { scriptConfigured, scriptEmail } from "@/lib/googleScript";

// Builds and sends the "new demo request" email to the Paytoken team, with an
// "Add to Google Calendar" button and an .ics calendar file attached.
// Needs RESEND_API_KEY and LEAD_NOTIFY_EMAIL (the email of your Resend account).

const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const IST = "Asia/Kolkata";
const fmtIST = (d) => d.toLocaleString("en-IN", { timeZone: IST, weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });
const utcStamp = (d) => d.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");

// When to put the reminder: the customer's preferred time, or else the next 10:00 am India time.
export function reminderTime(lead, now = new Date()) {
  if (lead.preferred_at) {
    const p = new Date(lead.preferred_at);
    return { start: p, minutes: 30, kind: "demo" };
  }
  const ist = new Date(now.getTime() + 5.5 * 3600 * 1000); // shift to read the IST wall clock from UTC fields
  const tenToday = Date.UTC(ist.getUTCFullYear(), ist.getUTCMonth(), ist.getUTCDate(), 10, 0) - 5.5 * 3600 * 1000;
  const start = new Date(now.getTime() < tenToday - 30 * 60 * 1000 ? tenToday : tenToday + 24 * 3600 * 1000);
  return { start, minutes: 15, kind: "call" };
}

export function eventText(lead) {
  const title = `${lead.source === "referral" ? "Call referred shop" : "Paytoken demo"}: ${lead.shop_name} (${lead.name})`;
  const details = [
    lead.source === "referral" ? `Referred by: ${lead.referrer_name} (+91 ${lead.referrer_phone})` : "",
    `Name: ${lead.name}`,
    `Phone: +91 ${lead.phone}`,
    `Shop: ${lead.shop_name} (${lead.shop_type})`,
    lead.area ? `Area: ${lead.area}` : "",
    lead.message ? `Message: ${lead.message}` : "",
    "",
    `WhatsApp: https://wa.me/91${lead.phone}`,
  ].filter((l) => l !== "").join("\n");
  return { title, details, location: lead.area || "" };
}

export function googleCalendarLink(lead, now) {
  const { start, minutes } = reminderTime(lead, now);
  const end = new Date(start.getTime() + minutes * 60 * 1000);
  const { title, details, location } = eventText(lead);
  const q = new URLSearchParams({ action: "TEMPLATE", text: title, dates: `${utcStamp(start)}/${utcStamp(end)}`, details, location, ctz: IST });
  return `https://calendar.google.com/calendar/render?${q}`;
}

export function icsFile(lead, now = new Date()) {
  const { start, minutes } = reminderTime(lead, now);
  const end = new Date(start.getTime() + minutes * 60 * 1000);
  const { title, details, location } = eventText(lead);
  const fold = (s) => s.replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\n/g, "\\n");
  return [
    "BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Paytoken//Leads//EN", "METHOD:PUBLISH",
    "BEGIN:VEVENT",
    `UID:lead-${lead.id || utcStamp(now)}@paytoken`,
    `DTSTAMP:${utcStamp(now)}`, `DTSTART:${utcStamp(start)}`, `DTEND:${utcStamp(end)}`,
    `SUMMARY:${fold(title)}`, `DESCRIPTION:${fold(details)}`, `LOCATION:${fold(location)}`,
    "BEGIN:VALARM", "TRIGGER:-PT30M", "ACTION:DISPLAY", `DESCRIPTION:${fold(title)}`, "END:VALARM",
    "END:VEVENT", "END:VCALENDAR", "",
  ].join("\r\n");
}

// The Paytoken logo for emails (a picture, since email apps don't show the website's drawing).
export const logoImg = () => {
  const site = (process.env.NEXT_PUBLIC_SITE_URL || "https://paytoken-app.vercel.app").replace(/\/+$/, "");
  return `<img src="${site}/brand/logo-on-red@2x.png" alt="Paytoken" height="40" style="display:block;height:40px;width:auto;border:0">`;
};

export function leadEmailHtml(lead, now = new Date()) {
  const { start, kind } = reminderTime(lead, now);
  const cal = googleCalendarLink(lead, now);
  const btn = (href, label, bg, fg = "#fff") =>
    `<a href="${esc(href)}" style="display:inline-block;background:${bg};color:${fg};text-decoration:none;font-weight:700;padding:12px 18px;border-radius:10px;margin:4px 6px 4px 0">${label}</a>`;
  const row = (k, v) => (v ? `<tr><td style="padding:6px 12px 6px 0;color:#7a5a4e">${k}</td><td style="padding:6px 0;font-weight:600">${esc(v)}</td></tr>` : "");
  return `<!doctype html><html><body style="margin:0;background:#fff8ef;font-family:Arial,sans-serif;color:#22110c">
  <div style="max-width:560px;margin:0 auto;padding:20px">
    <div style="background:#E8344F;color:#fff;border-radius:14px 14px 0 0;padding:16px 20px;font-size:20px;font-weight:800">${logoImg()}<div style="margin-top:10px">${lead.source === "referral" ? "New shop referral" : "New demo request"}</div></div>
    <div style="background:#fff;border:1px solid #efdccd;border-top:0;border-radius:0 0 14px 14px;padding:20px">
      <h2 style="margin:0 0 12px;font-size:22px">${esc(lead.shop_name)}</h2>
      <table style="border-collapse:collapse;font-size:15px">
        ${row("Referred by", lead.source === "referral" ? `${lead.referrer_name} (+91 ${lead.referrer_phone})` : "")}${row("Name", lead.name)}${row("Phone", "+91 " + lead.phone)}${row("Shop type", lead.shop_type)}${row("Plan chosen", lead.plan_label)}${row("Area", lead.area)}
        ${row("Preferred time", lead.preferred_at ? fmtIST(new Date(lead.preferred_at)) : "")}${row("Message", lead.message)}
      </table>
      <div style="margin-top:16px">
        ${btn(`tel:+91${lead.phone}`, "📞 Call", "#22110c")}
        ${btn(`https://wa.me/91${lead.phone}?text=${encodeURIComponent(lead.source === "referral" ? `Hi ${lead.name}, this is Paytoken. ${lead.referrer_name} suggested we show you how ${lead.shop_name} can stop khata losses. Can we visit for a free demo?` : `Hi ${lead.name}, this is Paytoken. Thanks for booking a demo for ${lead.shop_name}!`)}`, "WhatsApp", "#25d366", "#08321a")}
        ${btn(cal, "📅 Add to Google Calendar", "#f5b301", "#22110c")}
      </div>
      <p style="color:#7a5a4e;font-size:13px;margin:14px 0 0">
        Reminder: ${kind === "demo" ? "the demo time they chose" : "a call reminder"} on <strong>${esc(fmtIST(start))}</strong>.
        A calendar file (.ics) is attached for phone calendars.
      </p>
    </div>
  </div></body></html>`;
}

// Sends the email. Never throws: a failed email must not lose the lead (it is already saved).
export async function sendLeadEmail(lead, now = new Date()) {
  const key = process.env.RESEND_API_KEY;
  const to = process.env.LEAD_NOTIFY_EMAIL;
  if (!key || !to) {
    // No Resend: send it from your own Gmail through the Google Sheet's script, if that is set up.
    if (!scriptConfigured()) return { sent: false, reason: "not configured" };
    const r = await scriptEmail("team", `🎟️ ${lead.source === "referral" ? "New referral" : "New demo request"}: ${lead.shop_name} (${lead.area || lead.shop_type})`, leadEmailHtml(lead, now));
    return { sent: r.ok === true, via: "gmail" };
  }
  try {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json", "Idempotency-Key": `lead-${lead.id}` },
      body: JSON.stringify({
        from: process.env.LEAD_FROM_EMAIL || "Paytoken <onboarding@resend.dev>",
        to: [to],
        subject: `🎟️ ${lead.source === "referral" ? "New referral" : "New demo request"}: ${lead.shop_name} (${lead.area || lead.shop_type})`,
        html: leadEmailHtml(lead, now),
        attachments: [{ filename: "paytoken-demo.ics", content: Buffer.from(icsFile(lead, now)).toString("base64") }],
      }),
      signal: AbortSignal.timeout(6000),
    });
    return { sent: res.ok, status: res.status };
  } catch {
    return { sent: false, reason: "network" };
  }
}
