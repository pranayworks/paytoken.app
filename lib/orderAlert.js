import "server-only";
import webpush from "web-push";
import { vapidKeys, sendPush } from "@/lib/push";

const SITE = () => (process.env.NEXT_PUBLIC_SITE_URL || "https://paytoken-app.vercel.app").replace(/\/+$/, "");

// The words on the staff alert: "🔔 New order · Token #42" / "₹45 · 2× Tea, 1× Samosa · 💵 collect cash".
const onWay = (o) => !!o.pickup_at && !!o.paid_at && new Date(o.pickup_at).getTime() - new Date(o.paid_at).getTime() <= 31 * 60000;
const hhmm = (iso) => new Date(iso).toLocaleTimeString("en-IN", { timeZone: "Asia/Kolkata", hour: "numeric", minute: "2-digit" });
export function alertText(o) {
  const items = (o.items || []).filter((i) => i.qty > 0).map((i) => `${i.qty}× ${i.name}`);
  const list = items.slice(0, 4).join(", ") + (items.length > 4 ? ` +${items.length - 4} more` : "");
  const extra = [
    o.table_no ? `🍽️ Table ${o.table_no}` : "",
    o.payment_mode === "cash" && !o.cash_received_at ? "💵 collect cash" : "",
    o.payment_mode === "upi" && !o.upi_ok_at ? `💳 UPI to your ID: check ₹${o.amount}${o.upi_code ? ` (Paytoken ${o.upi_code})` : ""}` : "",
    o.pickup_at ? (onWay(o) ? `🛵 ON MY WAY · arriving ${hhmm(o.pickup_at)}` : `⏰ for later · ready by ${hhmm(o.pickup_at)}`) : "",
  ].filter(Boolean);
  return {
    title: o.pickup_at && onWay(o) ? `🛵 On-my-way order · Token #${o.token}` : `🔔 New order · Token #${o.token}`,
    body: [`₹${o.amount}`, list, ...extra].filter(Boolean).join(" · ").slice(0, 180),
  };
}

// A new paid order: buzz every staff phone that turned on order alerts for this shop. Sent once per order.
// Phones whose alert address no longer works (app uninstalled, alerts turned off) are removed.
export async function newOrderAlert(db, orderId) {
  const { data: claimed, error } = await db.from("orders").update({ staff_alert_at: new Date().toISOString() })
    .eq("id", orderId).is("staff_alert_at", null).in("status", ["paid"]).select("id, shop_id, token, amount, items, payment_mode, cash_received_at, table_no, pickup_at, paid_at");
  if (error || !claimed?.length) return 0; // already alerted, not paid, or the database isn't updated yet
  const o = claimed[0];
  if (!o.token) return 0;
  if (o.payment_mode === "upi") { // paid to the shop's own UPI ID: staff need the note to check it
    const { data: u } = await db.from("orders").select("upi_code, upi_ok_at").eq("id", o.id).maybeSingle();
    Object.assign(o, u || {});
  }
  await paidPushToCustomer(db, o).catch(() => {});
  const { data: subs } = await db.from("staff_push_subs").select("id, sub, fails").eq("shop_id", o.shop_id).limit(30);
  if (!subs?.length) return 0;
  const keys = await vapidKeys(db);
  if (!keys) return 0;
  const { title, body } = alertText(o);
  const payload = JSON.stringify({ title, body, url: `${SITE()}/dashboard/${o.shop_id}/kot`, tag: `order-${o.id}`, kind: "order" });
  let sent = 0;
  await Promise.all(subs.map(async (s) => {
    try {
      await webpush.sendNotification(s.sub, payload, {
        vapidDetails: { subject: "mailto:team@paytoken.app", publicKey: keys.publicKey, privateKey: keys.privateKey },
        TTL: 600, urgency: "high", topic: `o${o.id.replace(/-/g, "").slice(0, 28)}`,
      });
      sent += 1;
      await db.from("staff_push_subs").update({ last_ok_at: new Date().toISOString(), fails: 0 }).eq("id", s.id);
    } catch (e) {
      const code = e?.statusCode;
      if (code === 404 || code === 410) await db.from("staff_push_subs").delete().eq("id", s.id); // the phone unsubscribed: it re-registers next time the app opens
      else await db.from("staff_push_subs").update({ fails: (s.fails || 0) + 1 }).eq("id", s.id);
    }
  }));
  return sent;
}

// The customer's phone (if they allowed alerts when paying): "✅ Paid · your token is #42", so they know their
// token even if they locked the phone in the UPI app. The "ready" alert comes later from the kitchen.
async function paidPushToCustomer(db, o) {
  const { data: full } = await db.from("orders").select("id, push_sub, access_code, shop_id").eq("id", o.id).maybeSingle();
  if (!full?.push_sub) return false;
  return sendPush(db, full.push_sub, {
    title: `✅ Paid ₹${o.amount} · Token #${o.token}`,
    body: o.table_no ? "Your order is with the kitchen." : "We'll ring your phone again when it's ready.",
    url: `${SITE()}/s/${o.shop_id}/o/${o.id}?c=${full.access_code}`,
    tag: `paid-${o.id}`,
  });
}

// Runs the alert after the reply is sent (never slows down the customer's payment).
export function alertStaffLater(db, orderId, after) {
  const job = () => newOrderAlert(db, orderId).catch((e) => console.error("order alert failed", e?.message));
  if (typeof after === "function") { try { after(job); return; } catch { /* outside a request */ } }
  job();
}

// Any alert to the shop's staff phones (the ones that turned on order alerts), e.g. a wallet money-back request.
export async function staffPush(db, shopId, { title, body, url, tag }) {
  const { data: subs } = await db.from("staff_push_subs").select("id, sub, fails").eq("shop_id", shopId).limit(30);
  if (!subs?.length) return 0;
  const keys = await vapidKeys(db);
  if (!keys) return 0;
  const payload = JSON.stringify({ title, body, url: url.startsWith("http") ? url : `${SITE()}${url}`, tag, kind: "info" });
  let sent = 0;
  await Promise.all(subs.map(async (s) => {
    try {
      await webpush.sendNotification(s.sub, payload, { vapidDetails: { subject: "mailto:team@paytoken.app", publicKey: keys.publicKey, privateKey: keys.privateKey }, TTL: 3600, urgency: "normal" });
      sent += 1;
    } catch (e) {
      if (e?.statusCode === 404 || e?.statusCode === 410) await db.from("staff_push_subs").delete().eq("id", s.id);
    }
  }));
  return sent;
}
