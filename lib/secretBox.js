import "server-only";
import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";

// Locks shops' payment secrets before they are saved in the database (AES-256-GCM).
// The lock key comes from GATEWAY_SECRET_KEY in Vercel, or, if that isn't set, from the
// Supabase service key (already secret, already in Vercel). A copy of the database alone can't open them.
// If the key in Vercel is ever changed, saved secrets can't be opened: shops paste their keys again.
function key() {
  const src = process.env.GATEWAY_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!src) throw new Error("No key to lock payment secrets");
  return createHash("sha256").update("paytoken-gateway-v1:" + src).digest();
}

export const canLockSecrets = () => !!(process.env.GATEWAY_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY);

export function lockSecret(plain) {
  const iv = randomBytes(12);
  const c = createCipheriv("aes-256-gcm", key(), iv);
  const enc = Buffer.concat([c.update(String(plain), "utf8"), c.final()]);
  return ["v1", iv.toString("base64"), c.getAuthTag().toString("base64"), enc.toString("base64")].join(".");
}

export function openSecret(box) {
  const [v, iv, tag, enc] = String(box || "").split(".");
  if (v !== "v1" || !iv || !tag || !enc) throw new Error("Unreadable secret");
  const d = createDecipheriv("aes-256-gcm", key(), Buffer.from(iv, "base64"));
  d.setAuthTag(Buffer.from(tag, "base64"));
  return Buffer.concat([d.update(Buffer.from(enc, "base64")), d.final()]).toString("utf8");
}
