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
    const json = await res.json().catch(() => ({}));
    return json && typeof json === "object" ? json : { ok: false };
  } catch (e) {
    return { ok: false, error: String(e?.message || e) };
  }
}

// One payment to Paytoken: a row in the sheet + an email to you.
export const notePayment = (payment) => callScript("payment", { payment });

// An email from your Gmail. to: an address, or "team" for yourself.
export const scriptEmail = (to, subject, html) => callScript("email", { to, subject, html });
