import "server-only";
import { cashfreeRefundStatusFor } from "@/lib/shopGateway";

// Online refunds from the last 10 days: asks Cashfree whether each one has reached the customer yet,
// saves the answer, and returns the ones that haven't after a day (or failed) so the team can follow up.
export async function checkRefunds(db) {
  const since = new Date(Date.now() - 10 * 86400000).toISOString();
  const { data: orders, error } = await db.from("orders").select("id, shop_id, token, day, refunds, shops(name)")
    .gt("refunded_amount", 0).gte("created_at", since).limit(300);
  if (error) return { checked: 0, stuck: [] }; // database update 041 not run yet
  const stuck = [];
  let checked = 0;
  for (const o of orders || []) {
    const refunds = Array.isArray(o.refunds) ? o.refunds.map((r) => ({ ...r })) : [];
    let changed = false;
    for (const r of refunds) {
      if (r.how !== "online" || !r.id || r.status === "SUCCESS") continue;
      if (checked < 40) {
        checked += 1;
        try {
          const s = await cashfreeRefundStatusFor(db, o.shop_id, o.id, r.id);
          if (s.status !== r.status) { r.status = s.status; r.note = s.note; changed = true; }
        } catch {}
      }
      const old = Date.now() - new Date(r.at).getTime() > 24 * 3600000;
      if (r.status !== "SUCCESS" && (old || ["CANCELLED", "ONHOLD"].includes(r.status))) {
        stuck.push({ shop: o.shops?.name || "", token: o.token, day: o.day, amount: r.amount, status: r.status || "PENDING", note: r.note || "" });
      }
    }
    if (changed) await db.from("orders").update({ refunds }).eq("id", o.id);
  }
  return { checked, stuck };
}
