import "server-only";
import { randomBytes, createHash } from "node:crypto";

// Keys the server makes for itself once and keeps in app_secrets (server only), so nothing extra
// needs adding in Vercel. make() builds the value the first time.
const cache = new Map();
export async function serverSecret(db, name, make) {
  if (cache.has(name)) return cache.get(name);
  const { data, error } = await db.from("app_secrets").select("value").eq("name", name).maybeSingle();
  if (error) return null; // database update 042 not run yet
  if (data?.value) { cache.set(name, data.value); return data.value; }
  const value = await make();
  await db.from("app_secrets").insert({ name, value });
  // Two servers at once: keep whichever was saved first.
  const { data: again } = await db.from("app_secrets").select("value").eq("name", name).maybeSingle();
  const v = again?.value || value;
  cache.set(name, v);
  return v;
}

// Loyalty: a one-way code for "this phone at this shop". The number itself is never stored.
export async function loyaltyKey(db, shopId, phone) {
  const salt = await serverSecret(db, "loyalty_salt", () => randomBytes(32).toString("hex"));
  if (!salt) return null;
  return createHash("sha256").update(`${salt}|${shopId}|${phone}`).digest("hex");
}

// WhatsApp ordering: a one-way code for a customer's WhatsApp number (the number itself is never stored).
export async function waPhoneKey(db, phone) {
  const salt = await serverSecret(db, "wa_salt", () => randomBytes(32).toString("hex"));
  if (!salt) return null;
  return createHash("sha256").update(`${salt}|wa|${phone}`).digest("hex");
}
