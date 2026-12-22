import "server-only";
import { isDeletedShop } from "@/lib/deletedShop";
import { checkRefunds } from "@/lib/refundCheck";
import { gmailSend, gmailConfigured } from "@/lib/mailer";
import { scriptEmail, emailConfigured } from "@/lib/googleScript";

const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const rupees = (n) => `₹${Math.round(Number(n || 0)).toLocaleString("en-IN")}`;
const site = () => (process.env.NEXT_PUBLIC_SITE_URL || "https://paytoken-app.vercel.app").replace(/\/+$/, "");
// Start of an India day as an ISO time. offset 0 = today, -1 = yesterday.
const indiaDayStart = (offset = 0) => {
  const d = new Date(Date.now() + 5.5 * 3600000);
  d.setUTCHours(0, 0, 0, 0);
  return new Date(d.getTime() + offset * 86400000 - 5.5 * 3600000);
};

// The numbers for the morning email.
export async function morningData(db) {
  const yStart = indiaDayStart(-1), tStart = indiaDayStart(0), weekAgo = indiaDayStart(-7);
  const { data: shops } = await db.from("shops").select("id, name, area, suspended, admin_note, paid_until, payment_mode, created_at, accepting_orders");
  const live = (shops || []).filter((s) => !isDeletedShop(s));
  const { data: orders } = await db.from("orders").select("shop_id, amount, status, payment_mode, created_at")
    .gte("created_at", weekAgo.toISOString()).lt("created_at", tStart.toISOString()).in("status", ["paid", "handed_over"]).limit(50000);
  const per = {};
  for (const o of orders || []) {
    const p = (per[o.shop_id] ||= { y: 0, yAmt: 0, week: 0, cash: 0 });
    p.week += 1;
    if (o.created_at >= yStart.toISOString()) { p.y += 1; p.yAmt += o.amount; if (o.payment_mode === "cash") p.cash += o.amount; }
  }
  const rows = live.map((s) => ({ ...s, ...(per[s.id] || { y: 0, yAmt: 0, week: 0, cash: 0 }) })).sort((a, b) => b.yAmt - a.yAmt);
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date());
  const in7 = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date(Date.now() + 7 * 86400000));
  const since24 = new Date(Date.now() - 86400000).toISOString();
  const [{ count: leads }, { count: help }, { data: gateways }] = await Promise.all([
    db.from("leads").select("id", { count: "exact", head: true }).gte("created_at", since24),
    db.from("help_requests").select("id", { count: "exact", head: true }).eq("status", "open"),
    db.from("shop_gateways").select("shop_id, status").neq("status", "ok"),
  ]);
  const refunds = await checkRefunds(db).catch(() => ({ stuck: [] }));
  return {
    refundsStuck: refunds.stuck,
    day: new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", weekday: "long", day: "numeric", month: "short" }).format(yStart),
    totalOrders: rows.reduce((n, r) => n + r.y, 0), totalAmt: rows.reduce((n, r) => n + r.yAmt, 0),
    rows,
    quiet: rows.filter((r) => !r.suspended && r.y === 0 && new Date(r.created_at) < yStart),
    renewSoon: live.filter((s) => s.paid_until && s.paid_until >= today && s.paid_until <= in7),
    overdue: live.filter((s) => s.paid_until && s.paid_until < today && !s.suspended),
    payDown: (gateways || []).map((g) => live.find((s) => s.id === g.shop_id)).filter(Boolean),
    leads: leads || 0, help: help || 0,
  };
}

export function morningHtml(d) {
  const li = (arr, f) => arr.length ? `<ul style="margin:4px 0 12px;padding-left:20px">${arr.slice(0, 15).map((x) => `<li>${f(x)}</li>`).join("")}${arr.length > 15 ? `<li>…and ${arr.length - 15} more</li>` : ""}</ul>` : `<p style="margin:4px 0 12px;color:#065f46">None ✓</p>`;
  const sec = (title, body) => `<h3 style="margin:16px 0 4px">${title}</h3>${body}`;
  const top = d.rows.filter((r) => r.y > 0);
  return `<div style="font-family:Arial,sans-serif;max-width:640px;font-size:15px;color:#1f1720">
  <h2 style="margin:0 0 4px">☀️ Good morning! Paytoken report</h2><p style="margin:0;color:#666">${esc(d.day)} (yesterday)</p>
  <div style="display:flex;gap:10px;flex-wrap:wrap;margin:14px 0">
    <div style="background:#fff8f5;border-radius:10px;padding:10px 14px"><b style="font-size:22px">${d.totalOrders}</b><br>orders</div>
    <div style="background:#fff8f5;border-radius:10px;padding:10px 14px"><b style="font-size:22px">${rupees(d.totalAmt)}</b><br>through Paytoken</div>
    <div style="background:#fff8f5;border-radius:10px;padding:10px 14px"><b style="font-size:22px">${d.leads}</b><br>new demo requests</div>
    <div style="background:${d.help ? "#fef2f2" : "#fff8f5"};border-radius:10px;padding:10px 14px"><b style="font-size:22px">${d.help}</b><br>open Help requests</div>
  </div>
  ${sec("🏪 Shops yesterday", top.length ? li(top, (r) => `<b>${esc(r.name)}</b>: ${r.y} orders · ${rupees(r.yAmt)}${r.cash ? ` (cash ${rupees(r.cash)})` : ""}`) : `<p style="margin:4px 0 12px">No orders yesterday.</p>`)}
  ${sec("😴 No orders yesterday (call them: is something wrong?)", li(d.quiet, (r) => `<b>${esc(r.name)}</b>${r.area ? `, ${esc(r.area)}` : ""} · ${r.week} orders in the last 7 days${r.accepting_orders === false ? " · QR orders are OFF" : ""}`))}
  ${(d.refundsStuck || []).length ? sec("↩️ Online refunds not reached the customer yet (check in Cashfree)", li(d.refundsStuck, (r) => `<b>${esc(r.shop)}</b> · token #${r.token} (${esc(r.day)}) · ₹${r.amount} · ${esc(r.status)}${r.note ? ` (${esc(r.note)})` : ""}`)) : ""}
  ${sec("💳 Online payments not working", li(d.payDown, (r) => `<b>${esc(r.name)}</b>: check their Cashfree keys`))}
  ${sec("📅 Plan renews in the next 7 days", li(d.renewSoon, (r) => `<b>${esc(r.name)}</b> · ${esc(r.paid_until)}`))}
  ${sec("⏰ Plan overdue", li(d.overdue, (r) => `<b>${esc(r.name)}</b> · ended ${esc(r.paid_until)}`))}
  <p style="margin-top:18px"><a href="${site()}/admin" style="background:#CC1F3C;color:#fff;text-decoration:none;font-weight:700;padding:10px 16px;border-radius:8px">Open the team console</a></p></div>`;
}

export async function sendMorning(db) {
  if (!emailConfigured()) return { ok: false, error: "Email isn't set up (GMAIL_USER + GMAIL_APP_PASSWORD)." };
  const d = await morningData(db);
  const subject = `☀️ Paytoken: ${d.totalOrders} orders · ${rupees(d.totalAmt)} yesterday${d.quiet.length ? ` · ${d.quiet.length} quiet shop${d.quiet.length > 1 ? "s" : ""}` : ""}${d.help ? ` · ${d.help} help` : ""}`;
  const html = morningHtml(d);
  const r = gmailConfigured() ? await gmailSend("team", subject, html) : await scriptEmail("team", subject, html);
  return { ok: r.ok, error: r.error, orders: d.totalOrders, quiet: d.quiet.length };
}
