import "server-only";
import { createHash } from "node:crypto";
import { loyaltyKey } from "@/lib/secrets";
import { pointsRules, pointsEarned } from "@/lib/pointsMath";

// A phone's points at a shop: earned from paid bills in the last N days, minus points spent (orders that are
// paid, or still waiting for payment in the last 30 minutes, so the same points can't be spent twice).
export async function pointsBalance(db, shop, key, now = new Date()) {
  const rules = pointsRules(shop);
  const since = new Date(now.getTime() - rules.days * 86400000).toISOString();
  const { data, error } = await db.from("orders").select("amount, tip, status, payment_mode, cash_received_at, points_used, points_bonus, created_at")
    .eq("shop_id", shop.id).eq("loyalty_key", key).gte("created_at", since).limit(5000);
  if (error) return null;
  let earned = 0, used = 0;
  const fresh = now.getTime() - 30 * 60000;
  for (const o of data || []) {
    const paid = ["paid", "handed_over"].includes(o.status) && (o.payment_mode !== "cash" || o.cash_received_at || o.status === "handed_over");
    if (paid) earned += pointsEarned((Number(o.amount) || 0) - (Number(o.tip) || 0), rules) + (Number(o.points_bonus) || 0); // + double-points days
    const holds = ["paid", "handed_over"].includes(o.status) || (o.status === "awaiting_payment" && new Date(o.created_at).getTime() > fresh);
    if (holds) used += Number(o.points_used) || 0;
  }
  return { balance: Math.max(0, earned - used), earned, used, rules };
}

// "This phone has ordered here before on this device": a code given back with each order that had a phone.
// Spending points needs it, so someone who only knows another person's number can't spend their points.
export const pointsPass = (key) => createHash("sha256").update(`pt-points-pass|${key}`).digest("hex").slice(0, 32);

export async function pointsFor(db, shop, phone) {
  if (shop?.points_on !== true || !/^[6-9]\d{9}$/.test(phone || "")) return null;
  const key = await loyaltyKey(db, shop.id, phone);
  if (!key) return null;
  const b = await pointsBalance(db, shop, key);
  return b ? { key, ...b } : null;
}
