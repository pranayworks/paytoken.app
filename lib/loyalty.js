import "server-only";
import { loyaltyKey } from "@/lib/secrets";

// How many orders this phone has had at this shop that count for rewards:
// paid online, or cash actually collected (unpaid cash orders don't count). Cancelled ones don't count.
export async function loyaltyCount(db, shopId, key) {
  const { data, error } = await db.from("orders").select("payment_mode, cash_received_at, status")
    .eq("shop_id", shopId).eq("loyalty_key", key).in("status", ["paid", "handed_over"]).limit(5000);
  if (error) return null;
  return (data || []).filter((o) => o.payment_mode !== "cash" || o.cash_received_at || o.status === "handed_over").length;
}

export async function loyaltyFor(db, shop, phone) {
  if (!(shop.loyalty_every > 0) || !/^[6-9]\d{9}$/.test(phone || "")) return null;
  const key = await loyaltyKey(db, shop.id, phone);
  if (!key) return null;
  const count = await loyaltyCount(db, shop.id, key);
  if (count === null) return null;
  return { key, count, every: shop.loyalty_every, cap: shop.loyalty_cap || 0 };
}
