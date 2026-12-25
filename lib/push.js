import "server-only";
import webpush from "web-push";
import { serverSecret } from "@/lib/secrets";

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
