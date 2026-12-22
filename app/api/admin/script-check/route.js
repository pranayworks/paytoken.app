import { NextResponse } from "next/server";
import { isPlatformAdmin } from "@/lib/admin";
import { callScript, scriptEmail } from "@/lib/googleScript";
import { gmailConfigured, gmailSend, teamAddress } from "@/lib/mailer";

export const dynamic = "force-dynamic";

// Team only: is the Google Sheet script connected? Says what's wrong in plain words.
export async function GET(req) {
  if (!(await isPlatformAdmin(req))) return NextResponse.json({ error: "Not allowed" }, { status: 403 });
  // ?test=email: send a real test email to you and say exactly which way worked.
  if (new URL(req.url).searchParams.get("test") === "email") {
    const to = teamAddress();
    const html = `<div style="font-family:Arial,sans-serif;font-size:16px"><h2>✅ Paytoken emails are working</h2><p>Welcome emails, forgot-password emails, Help requests and payment notes will reach people.</p><p style="color:#666">Sent ${new Date().toLocaleString("en-IN", { timeZone: "Asia/Kolkata" })}</p></div>`;
    if (gmailConfigured()) {
      const g = await gmailSend("team", "✅ Paytoken test email", html);
      if (g.ok) return NextResponse.json({ ok: true, why: `Test email sent to ${to} through Gmail ✓ Check your inbox (and Spam).` });
      const sc = await scriptEmail("team", "✅ Paytoken test email", html);
      if (sc.ok) return NextResponse.json({ ok: true, why: `Gmail direct failed (${g.error}), but the Google Sheet script sent it ✓` });
      return NextResponse.json({ ok: false, why: /app password/i.test(g.error) ? "Gmail refused the app password. Make a new App password (Google Account → Security → 2-Step Verification → App passwords), paste it into GMAIL_APP_PASSWORD in Vercel, and redeploy." : `Gmail could not send: ${g.error}` });
    }
    const sc = await scriptEmail("team", "✅ Paytoken test email", html);
    if (sc.ok) return NextResponse.json({ ok: true, why: "Test email sent through the Google Sheet script ✓ Check your inbox." });
    return NextResponse.json({ ok: false, why: "No email can be sent yet. Easiest fix: add GMAIL_USER and GMAIL_APP_PASSWORD in Vercel (see the steps from Claude), then redeploy and press this again." });
  }
  const url = (process.env.GOOGLE_SCRIPT_URL || "").trim();
  const secret = (process.env.GOOGLE_SCRIPT_SECRET || "").trim();
  if (!url) return NextResponse.json({ ok: false, why: "GOOGLE_SCRIPT_URL is missing in Vercel (Production), or you didn't redeploy after adding it." });
  if (!secret) return NextResponse.json({ ok: false, why: "GOOGLE_SCRIPT_SECRET is missing in Vercel (Production), or you didn't redeploy after adding it." });
  if (!/^https:\/\/script\.google\.com\/macros\/s\/[^/]+\/exec$/.test(url)) return NextResponse.json({ ok: false, why: "GOOGLE_SCRIPT_URL doesn't look right. It must be the Web app URL that starts with https://script.google.com/macros/s/ and ends with /exec (not the Deployment ID)." });
  const r = await callScript("ping");
  if (r.ok) return NextResponse.json({ ok: true, why: `Connected ✓ Emails will go from ${r.owner || "your Gmail"}.` });
  if (r.error === "not allowed") return NextResponse.json({ ok: false, why: "The script answered, but the secret doesn't match. Run setup again in Apps Script, copy the code from the log exactly (no spaces), update GOOGLE_SCRIPT_SECRET in Vercel, and redeploy." });
  if (r.error === "not json") return NextResponse.json({ ok: false, why: (r.status === 401 || r.status === 403 || /accounts\.google|sign in|signin/i.test(`${r.finalUrl} ${r.preview}`)) ? `Google blocked the call (${r.status}): the web app is not open to "Anyone". In Apps Script: Deploy → New deployment → ⚙ Web app → Execute as: Me → Who has access: Anyone → Deploy → Authorize. Copy the NEW Web app URL (ends in /exec, not /dev) into Vercel GOOGLE_SCRIPT_URL and redeploy Vercel.` : `The script didn't answer properly (${r.status}). ${r.preview || ""}`.trim() });
  if (r.error === "unknown action") return NextResponse.json({ ok: false, why: "The script is an old copy. Paste the latest Paytoken-Google-Script.gs, Save, then Deploy → Manage deployments → ✏️ Edit → Version: New version → Deploy." });
  return NextResponse.json({ ok: false, why: `Could not reach the script: ${r.error || "no answer"}.` });
}
