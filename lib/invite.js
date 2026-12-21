import "server-only";
import { randomBytes } from "node:crypto";
import { setPasswordLink } from "@/lib/accounts";

const ABC = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789"; // no 0/O, 1/l/I: easy to read aloud
const site = () => (process.env.NEXT_PUBLIC_SITE_URL || "https://paytoken-app.vercel.app").replace(/\/+$/, "");

// 12 random characters (about 70 bits): impossible to guess.
export function newCode() {
  const b = randomBytes(12);
  return Array.from(b, (x) => ABC[x % ABC.length]).join("");
}

// A short welcome link for a shop's owner: paytoken-app.vercel.app/w/<code>. Works once, for 7 days.
// Older unused links for the same shop stop working. If database update 034 isn't run yet, falls back to
// the old Supabase link so creating clients never breaks.
// memberId: a staff member's link (it replaces only that person's older link, never the owner's).
export async function makeInvite(db, { shopId, email, ownerName = "", by = null, hours = 7 * 24, memberId = null }) {
  const code = newCode();
  const now = new Date().toISOString();
  const older = () => db.from("shop_invites").update({ expires_at: now }).eq("shop_id", shopId).is("used_at", null).gt("expires_at", now);
  const { error: expErr } = await (memberId ? older().eq("member_id", memberId) : older().is("member_id", null));
  if (expErr && !memberId) await older(); // database update 036 not run yet: no staff links exist
  const row = { code, shop_id: shopId, email: String(email).toLowerCase(), owner_name: String(ownerName || "").slice(0, 80), created_by: by,
    expires_at: new Date(Date.now() + hours * 3600 * 1000).toISOString(), ...(memberId ? { member_id: memberId } : {}) };
  const { error } = await db.from("shop_invites").insert(row);
  if (memberId && error) throw new Error("Run database update 036 first.");
  if (error) return { link: await setPasswordLink(db, email), short: false };
  return { link: `${site()}/w/${code}`, short: true };
}

// The invite behind a code, with its state: ok | used | expired | missing.
export async function readInvite(db, code) {
  if (typeof code !== "string" || !/^[A-Za-z0-9]{10,40}$/.test(code)) return { state: "missing" };
  const { data: inv } = await db.from("shop_invites").select("*").eq("code", code).maybeSingle();
  if (!inv) return { state: "missing" };
  if (inv.used_at) return { state: "used", inv };
  if (new Date(inv.expires_at) <= new Date()) return { state: "expired", inv };
  return { state: "ok", inv };
}
