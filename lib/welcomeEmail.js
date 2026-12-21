const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

// The email a new shop owner gets right after setting their password.
// It shows their login email; the password is never written in an email (anyone who sees the inbox could read it).
export function welcomeEmail({ name, shopName, email, site, menuUrl, shopId }) {
  const hi = name ? esc(name) : esc(shopName);
  const btn = (href, text, bg = "#CC1F3C") => `<a href="${esc(href)}" style="display:inline-block;background:${bg};color:#fff;text-decoration:none;font-weight:700;padding:12px 18px;border-radius:10px;margin:4px 6px 4px 0">${text}</a>`;
  const html = `<div style="font-family:Arial,Helvetica,sans-serif;max-width:560px;margin:auto;color:#1f1720;font-size:15px;line-height:1.55">
  <div style="background:#E8344F;color:#fff;padding:20px 22px;border-radius:14px 14px 0 0">
    <div style="font-size:22px;font-weight:800">Pay <span style="background:#F5B800;color:#1f1720;border-radius:8px;padding:2px 8px">token</span></div>
    <div style="font-size:24px;font-weight:800;margin-top:12px">Welcome to Paytoken, ${hi}! 🎉</div>
  </div>
  <div style="border:1px solid #eee;border-top:0;border-radius:0 0 14px 14px;padding:20px 22px">
    <p style="margin-top:0">Your Paytoken account for <b>${esc(shopName)}</b> is ready. Your customers can now scan your QR, order, pay and get a token.</p>
    <table style="border-collapse:collapse;width:100%;background:#fff8f5;border-radius:10px;margin:10px 0">
      <tr><td style="padding:10px 14px;color:#666">Login email</td><td style="padding:10px 14px"><b>${esc(email)}</b></td></tr>
      <tr><td style="padding:10px 14px;color:#666">Password</td><td style="padding:10px 14px">The one you just set <span style="color:#888">(we never send passwords by email, for your safety)</span></td></tr>
      <tr><td style="padding:10px 14px;color:#666">Sign in at</td><td style="padding:10px 14px"><a href="${esc(site)}/login">${esc(site.replace(/^https?:\/\//, ""))}/login</a></td></tr>
    </table>
    <p>${btn(`${site}/dashboard/${shopId}`, "Open my shop")}${btn(menuUrl, "See my customer menu", "#1f1720")}</p>
    <p style="margin-bottom:4px"><b>Your first 3 steps</b></p>
    <ol style="margin-top:0;padding-left:20px">
      <li>Check your menu and prices (Menu page). Add food photos if you like.</li>
      <li>Print your QR poster (QR &amp; posters page) and keep it at the counter.</li>
      <li>Keep the Live orders page open on the counter phone: new orders appear with a sound.</li>
    </ol>
    <p style="color:#555">మీ Paytoken ఖాతా సిద్ధంగా ఉంది. ఏదైనా సహాయం కావాలంటే మాకు WhatsApp చేయండి.</p>
    <p style="margin-bottom:0">Need help? Just reply to this email or WhatsApp us.<br><b>Team Paytoken</b></p>
  </div></div>`;
  return { subject: `Welcome to Paytoken, ${name || shopName}! Your account is ready 🎉`, html };
}

// "Forgot password?": a one-time link to choose a new password. Works once, for 1 hour.
export function resetEmail({ name, shopName, email, link }) {
  const hi = esc(name || shopName || "there");
  const html = `<div style="font-family:Arial,Helvetica,sans-serif;max-width:560px;margin:auto;color:#1f1720;font-size:15px;line-height:1.55">
  <div style="background:#E8344F;color:#fff;padding:20px 22px;border-radius:14px 14px 0 0">
    <div style="font-size:22px;font-weight:800">Pay <span style="background:#F5B800;color:#1f1720;border-radius:8px;padding:2px 8px">token</span></div>
    <div style="font-size:22px;font-weight:800;margin-top:12px">Set a new password</div>
  </div>
  <div style="border:1px solid #eee;border-top:0;border-radius:0 0 14px 14px;padding:20px 22px">
    <p style="margin-top:0">Hi ${hi}, someone (hopefully you) asked to reset the Paytoken password for <b>${esc(email)}</b>${shopName ? ` (${esc(shopName)})` : ""}.</p>
    <p><a href="${esc(link)}" style="display:inline-block;background:#CC1F3C;color:#fff;text-decoration:none;font-weight:700;padding:12px 18px;border-radius:10px">Choose a new password</a></p>
    <p style="color:#555;font-size:14px">This link works once, for 1 hour. If you didn't ask for this, ignore this email: your password stays the same.</p>
    <p style="color:#555">పాస్‌వర్డ్ మార్చాలంటే పై బటన్ నొక్కండి. మీరు అడగకపోతే ఈ మెయిల్‌ను పట్టించుకోకండి.</p>
    <p style="margin-bottom:0"><b>Team Paytoken</b></p>
  </div></div>`;
  return { subject: "Reset your Paytoken password", html };
}
