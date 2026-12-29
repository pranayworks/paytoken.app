import "server-only";
import { claim } from "@/lib/alerts";
import { emailConfigured, scriptEmail } from "@/lib/googleScript";
import { toMin, nowMin } from "@/lib/attendance";
import { lowStockAlerts, returnStock } from "@/lib/stock";
import { readyAlert } from "@/lib/push";
import { expireUpi } from "@/lib/upiCheck";

const NO_SHOW_MIN = 30;     // an unpaid cash order nobody came for is cancelled after 30 minutes
const AUTO_CLOSE_MIN = 120; // a paid token still open after 2 hours is closed
const indiaDay = (d = new Date()) => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(d);
const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
const site = () => (process.env.NEXT_PUBLIC_SITE_URL || "https://paytoken-app.vercel.app").replace(/\/+$/, "");

// Has the shop closed for today (15 minutes after its closing time)? Shops open past midnight never count as closed.
function pastClosing(shop, now = new Date()) {
  const open = toMin(shop?.opens_at), close = toMin(shop?.closes_at);
  if (close == null || (open != null && close <= open)) return false;
  return nowMin(now) >= close + 15;
}

// Runs every few minutes (from the health check). Cleans up the counter screen and tells owners what happened.
export async function counterSweep(db, now = new Date()) {
  const out = { noShow: 0, closed: 0, noCount: 0, readyResent: 0, upiExpired: 0 };
  // UPI paid straight to the shop that nobody confirmed within 15 minutes: dropped.
  out.upiExpired = await expireUpi(db, now).catch(() => 0);
  // Safety net: an order marked ready whose "it's ready" alert never went out (the counter phone lost
  // internet right after tapping Ready). Sends it now, once, if it is still waiting to be collected.
  try {
    const { data: missed } = await db.from("orders").select("id").eq("status", "paid").is("ready_sent", null)
      .not("ready_at", "is", null).gte("ready_at", new Date(now.getTime() - 20 * 60000).toISOString())
      .lte("ready_at", new Date(now.getTime() - 60000).toISOString()).limit(20);
    for (const m of missed || []) { const how = await readyAlert(db, m.id).catch(() => "none"); if (how !== "none") out.readyResent += 1; }
  } catch { /* older database: no ready_sent column */ }
  const { data: open, error } = await db.from("orders")
    .select("id, shop_id, day, token, items, status, payment_mode, cash_received_at, paid_at, pickup_at, table_no, session_id, shops(opens_at, closes_at)")
    .eq("status", "paid").lt("paid_at", new Date(now.getTime() - NO_SHOW_MIN * 60000).toISOString()).limit(500);
  if (error) return out; // database update 043 not run yet
  const today = indiaDay(now);
  for (const o of open || []) {
    if (o.table_no || o.session_id) continue; // table bills are closed by staff with the bill
    const waitFrom = Math.max(new Date(o.paid_at).getTime(), o.pickup_at ? new Date(o.pickup_at).getTime() : 0);
    const age = (now.getTime() - waitFrom) / 60000;
    const closed = o.day < today || pastClosing(o.shops, now);
    const cashDue = o.payment_mode === "cash" && !o.cash_received_at;
    if (cashDue && (age >= NO_SHOW_MIN || closed)) {
      const { error: e } = await db.from("orders").update({ status: "cancelled", no_show: true }).eq("id", o.id).eq("status", "paid").is("cash_received_at", null);
      if (!e) { out.noShow += 1; await returnStock(db, o, "auto: no-show").catch(() => {}); }
    } else if (!cashDue && (age >= AUTO_CLOSE_MIN || closed)) {
      const { error: e } = await db.from("orders").update({ status: "handed_over", handed_over_at: now.toISOString(), auto_closed: true }).eq("id", o.id).eq("status", "paid");
      if (!e) out.closed += 1;
    }
  }
  out.noCount = await noCountAlerts(db, now).catch(() => 0);
  out.lowStock = await lowStockAlerts(db).catch(() => 0);
  // Customers' numbers were only for "your order is ready": wipe them a day later.
  await db.from("orders").update({ notify_phone: null }).not("notify_phone", "is", null).lt("created_at", new Date(now.getTime() - 86400000).toISOString()).then(() => {}, () => {});
  return out;
}

// After closing: cash was taken today but nobody counted the cash drawer → tell the owner once.
async function noCountAlerts(db, now) {
  if (!emailConfigured()) return 0;
  const { error: noTable } = await db.from("system_alerts").select("key").limit(1);
  if (noTable) return 0; // without database update 040 we can't remember who was told, so we don't email at all
  const day = indiaDay(now);
  const { data: cash } = await db.from("orders").select("shop_id, amount, shops(name, owner_id, opens_at, closes_at)")
    .eq("day", day).eq("payment_mode", "cash").not("cash_received_at", "is", null).in("status", ["paid", "handed_over"]).limit(5000);
  const per = {};
  for (const o of cash || []) { if (pastClosing(o.shops, new Date(now.getTime() - 15 * 60000))) (per[o.shop_id] ||= { shop: o.shops, amt: 0, n: 0 }), per[o.shop_id].amt += o.amount, per[o.shop_id].n += 1; }
  let sent = 0;
  for (const [shopId, p] of Object.entries(per)) {
    const { count } = await db.from("cash_tallies").select("id", { count: "exact", head: true }).eq("shop_id", shopId).eq("day", day);
    if (count) continue;
    if (!(await claim(db, `nocount-${shopId}-${day}`, 24 * 60))) continue;
    const { data: u } = await db.auth.admin.getUserById(p.shop.owner_id);
    if (!u?.user?.email) continue;
    await scriptEmail(u.user.email, `💵 No cash count today · ${p.shop.name}`, `<div style="font-family:Arial,sans-serif;font-size:15px;max-width:560px">
      <h2 style="margin:0 0 6px">💵 Nobody counted the cash today</h2>
      <p>${esc(p.shop.name)} took <b>₹${p.amt}</b> in cash today (${p.n} orders), but no closing cash count was saved.</p>
      <p>Ask the cashier to tap <b>"Count cash"</b> on the Live orders screen now. The app then shows if anything is short.</p>
      <a href="${site()}/dashboard/${shopId}/kot" style="background:#CC1F3C;color:#fff;text-decoration:none;font-weight:700;padding:9px 14px;border-radius:8px">Open Live orders</a></div>`);
    sent += 1;
  }
  return sent;
}

// A cash count came out short (or well over): email the owner straight away.
export async function cashCountAlert(db, shop, tally) {
  if (!emailConfigured() || !tally) return false;
  if (!(tally.difference < 0 || tally.difference >= 100)) return false;
  const { data: u } = await db.auth.admin.getUserById(shop.owner_id);
  if (!u?.user?.email) return false;
  const short = tally.difference < 0;
  await scriptEmail(u.user.email, `${short ? "⚠️ Cash SHORT" : "💵 Extra cash"} ₹${Math.abs(tally.difference)} · ${shop.name}`, `<div style="font-family:Arial,sans-serif;font-size:15px;max-width:560px">
    <h2 style="margin:0 0 6px">${short ? "⚠️ The cash drawer is short" : "💵 More cash than expected"}</h2>
    <p>Counted <b>₹${tally.counted}</b>. Expected <b>₹${tally.opening + tally.expected_sales}</b> (opening ₹${tally.opening} + cash orders ₹${tally.expected_sales}).</p>
    <p style="font-size:18px"><b>${short ? "Short" : "Extra"}: ₹${Math.abs(tally.difference)}</b></p>
    <p style="color:#555">Counted by ${esc(tally.by_name || tally.by_role || "staff")}${tally.note ? `. Note: "${esc(tally.note)}"` : ""}.</p>
    <a href="${site()}/dashboard/${shop.id}/report" style="background:#CC1F3C;color:#fff;text-decoration:none;font-weight:700;padding:9px 14px;border-radius:8px">See cash checks</a></div>`);
  return true;
}
