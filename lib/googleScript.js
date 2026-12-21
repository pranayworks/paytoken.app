import "server-only";

// Your Google Sheet's script (see Paytoken-Google-Script.gs): writes each payment into the sheet and
// sends emails from your own Gmail. Set GOOGLE_SCRIPT_URL and GOOGLE_SCRIPT_SECRET in Vercel. Never throws.
export const scriptConfigured = () => !!(process.env.GOOGLE_SCRIPT_URL && process.env.GOOGLE_SCRIPT_SECRET);

export async function callScript(action, data = {}) {
  if (!scriptConfigured()) return { ok: false, error: "not configured" };
  try {
    const res = await fetch(process.env.GOOGLE_SCRIPT_URL, {
      method: "POST",
      headers: { "Content-Type": "text/plain;charset=utf-8" }, // Apps Script reads the raw body
      body: JSON.stringify({ secret: process.env.GOOGLE_SCRIPT_SECRET, action, ...data }),
      redirect: "follow",
      signal: AbortSignal.timeout(15000),
    });
    const text = await res.text();
    try {
      const json = JSON.parse(text);
      return json && typeof json === "object" ? json : { ok: false };
    } catch {
      // Not JSON: usually a Google sign-in page (the web app isn't set to "Anyone") or a wrong URL.
      return { ok: false, error: "not json", status: res.status, finalUrl: res.url, preview: text.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim().slice(0, 160) };
    }
  } catch (e) {
    return { ok: false, error: String(e?.message || e) };
  }
}

// One payment to Paytoken: a row in the sheet + an email to you.
export const notePayment = (payment) => callScript("payment", { payment });

// An email from your Gmail. to: an address, or "team" for yourself.
export const scriptEmail = (to, subject, html) => callScript("email", { to, subject, html });
