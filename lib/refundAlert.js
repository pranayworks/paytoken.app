import { emailConfigured, scriptEmail } from "@/lib/googleScript";
const site = () => (process.env.NEXT_PUBLIC_SITE_URL || "https://paytoken-app.vercel.app").replace(/\/+$/, "");

const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
const HOW = { online: "sent back to the customer's UPI / card (Cashfree)", cash: "given back in CASH by staff", unpaid: "taken off the bill (customer hadn't paid yet)", test: "test order" };

// Emails the shop owner when staff refund an order: who, how much, which token, and how the money went back.
export async function refundAlert(db, shop, order, entry) {
  if (!emailConfigured()) return;
  const { data } = await db.auth.admin.getUserById(shop.owner_id);
  const to = data?.user?.email;
  if (!to) return;
  const what = entry.items.map((x) => `${x.qty} × ${esc(x.name)}`).join(", ");
  const html = `<div style="font-family:Arial,sans-serif;font-size:15px;max-width:560px">
    <h2 style="margin:0 0 6px">↩️ Refund at ${esc(shop.name)}</h2>
    <p style="margin:0 0 10px"><b>₹${entry.amount}</b> on token <b>#${order.token}</b>: ${what} ran out.</p>
    <p style="margin:0 0 10px">Money ${HOW[entry.how] || esc(entry.how)}.</p>
    <p style="margin:0 0 14px;color:#555">Done by ${esc(entry.by || entry.role)} (${esc(entry.role)}) at ${new Date(entry.at).toLocaleTimeString("en-IN", { timeZone: "Asia/Kolkata", hour: "numeric", minute: "2-digit" })}.${entry.how === "cash" ? " Check the cash box matches." : ""}</p>
    <a href="${site()}/dashboard/${shop.id}/report" style="background:#CC1F3C;color:#fff;text-decoration:none;font-weight:700;padding:9px 14px;border-radius:8px">See today's refunds</a></div>`;
  await scriptEmail(to, `↩️ ₹${entry.amount} refund on token #${order.token} · ${shop.name}`, html);
}
