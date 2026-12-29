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

// Comeback offer: a regular (at least one earlier order with this number) who hasn't ordered for N days
// gets Rs X off this order. Counted from the same one-way phone code as rewards; nothing else is kept.
export async function comebackFor(db, shop, phone, now = new Date()) {
  const off = Number(shop.comeback_off) || 0;
  if (!(off > 0) || !/^[6-9]\d{9}$/.test(phone || "")) return null;
  const key = await loyaltyKey(db, shop.id, phone);
  if (!key) return null;
  const { data, error } = await db.from("orders").select("created_at").eq("shop_id", shop.id).eq("loyalty_key", key)
    .in("status", ["paid", "handed_over"]).order("created_at", { ascending: false }).limit(1);
  if (error) return null;
  if (!data?.length) return { key, off: 0, days: null }; // first visit: no offer, but remembered (as a one-way code) for next time
  const days = (now.getTime() - new Date(data[0].created_at).getTime()) / 86400000;
  const need = Number(shop.comeback_days) || 14;
  return { key, off: days >= need ? off : 0, days: Math.floor(days) };
}
