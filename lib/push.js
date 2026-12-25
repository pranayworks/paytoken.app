import "server-only";
import webpush from "web-push";
import { serverSecret } from "@/lib/secrets";
import { sendTemplate } from "@/lib/whatsapp";

// Web push ("your tea is ready" on a locked phone). The key pair is made once by the server and kept in app_secrets.
export async function vapidKeys(db) {
  const raw = await serverSecret(db, "vapid_keys", () => JSON.stringify(webpush.generateVAPIDKeys()));
  if (!raw) return null;
  try { return JSON.parse(raw); } catch { return null; }
}

// A phone's push address, checked before saving: https endpoint at a known push service, and its two keys.
export function cleanSub(sub) {
  if (!sub || typeof sub !== "object") return null;
  const { endpoint, keys } = sub;
  if (typeof endpoint !== "string" || endpoint.length > 800 || !/^https:\/\/[a-z0-9.-]+\//i.test(endpoint)) return null;
  const host = new URL(endpoint).hostname;
  if (!/(googleapis\.com|mozilla\.com|mozaws\.net|windows\.com|notify\.windows\.com|push\.apple\.com)$/i.test(host)) return null;
  if (!keys || typeof keys.p256dh !== "string" || typeof keys.auth !== "string" || keys.p256dh.length > 200 || keys.auth.length > 100) return null;
  return { endpoint, keys: { p256dh: keys.p256dh, auth: keys.auth } };
}

// Sends one alert. Returns true if the push service took it.
export async function sendPush(db, sub, payload) {
  const keys = await vapidKeys(db);
  if (!keys || !sub) return false;
  try {
    await webpush.sendNotification(sub, JSON.stringify(payload), {
      vapidDetails: { subject: "mailto:team@paytoken.app", publicKey: keys.publicKey, privateKey: keys.privateKey },
      TTL: 900, urgency: "high",
    });
    return true;
  } catch (e) { console.error("push failed", e?.statusCode || "", String(e?.body || e?.message || "").slice(0, 200)); return false; }
}

// The order is ready: buzz the customer's phone (if they turned alerts on).
export async function readyPush(db, orderId) {
  const { data: o } = await db.from("orders").select("id, shop_id, token, push_sub, access_code, shops(name)").eq("id", orderId).maybeSingle();
  if (!o?.push_sub) return false;
  return readyPushFor(db, o);
}

// "Your order is ready": a phone notification if they allowed it, otherwise a WhatsApp message to the number
// they typed when paying (no tap needed). Returns how it went: "push", "whatsapp" or "none".
export async function readyAlert(db, orderId) {
  const { data: o, error } = await db.from("orders").select("id, shop_id, token, push_sub, notify_phone, ready_sent, access_code, shops(name)").eq("id", orderId).maybeSingle();
  if (error || !o || o.ready_sent) return o?.ready_sent || "none"; // never twice
  let how = "none";
  if (o.push_sub && (await readyPushFor(db, o))) how = "push";
  else if (o.notify_phone) {
    const r = await sendTemplate(o.notify_phone, process.env.WHATSAPP_READY_TEMPLATE || "order_ready", [o.token, o.shops?.name || "the shop"], process.env.WHATSAPP_READY_LANG || "en");
    if (r.sent) how = "whatsapp"; else if (r.error !== "not configured") console.error("ready WhatsApp not sent", { order: o.id, error: r.error });
  }
  await db.from("orders").update({ ready_sent: how }).eq("id", o.id);
  return how;
}

async function readyPushFor(db, o) {
  const site = (process.env.NEXT_PUBLIC_SITE_URL || "https://paytoken-app.vercel.app").replace(/\/+$/, "");
  const ok = await sendPush(db, o.push_sub, {
    title: `✅ Token #${o.token} is READY`,
    body: `${o.shops?.name || "Your order"}: please collect it at the counter.`,
    url: `${site}/s/${o.shop_id}/o/${o.id}?c=${o.access_code}`,
    tag: `ready-${o.id}`,
  });
  if (!ok) console.error("ready alert not delivered", { order: o.id }); // shows in the error monitor
  return ok;
}
