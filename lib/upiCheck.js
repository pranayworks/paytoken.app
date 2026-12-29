import "server-only";
import { returnStock } from "@/lib/stock";
import { UPI_WAIT_MIN } from "@/lib/upiDirect";

// Shops on "Use my own UPI ID": the customer has the token already; staff tick "UPI received" before handing over.
const COLS = "id, shop_id, status, payment_mode, upi_code, upi_ok_at, upi_checked_by, amount, items, created_at, token, ready_at";
// Dropped by itself for not being checked, but the money did come: staff can still tick it for an hour.
const LATE_MIN = 60;
const by40 = (by) => String(by || "").slice(0, 60);

export async function confirmUpi(db, shopId, orderId, by) {
  const { data: o } = await db.from("orders").select(COLS).eq("id", orderId).maybeSingle();
  if (!o || o.shop_id !== shopId || o.payment_mode !== "upi") return { error: "Order not found", status: 404 };
  if (o.upi_ok_at) return { ok: true, token: o.token, already: true };
  const late = o.status === "cancelled" && !o.upi_checked_by && Date.now() - new Date(o.created_at).getTime() < LATE_MIN * 60000;
  if (o.status !== "paid" && !late) return { error: o.status === "cancelled" ? "This UPI order was already marked Not received." : "This order changed. Please refresh.", status: 409 };
  const { data: done, error } = await db.from("orders").update({ status: "paid", upi_ok_at: new Date().toISOString(), upi_checked_by: `✓ ${by40(by)}` })
    .eq("id", o.id).is("upi_ok_at", null).in("status", late ? ["cancelled"] : ["paid"]).select("id");
  if (error) return { error: "Could not save. Please try again.", status: 500 };
  if (!done?.length) return { error: "This order changed. Please refresh.", status: 409 };
  return { ok: true, token: o.token };
}

// Staff didn't get the money: the token is cancelled and its items go back in stock.
export async function rejectUpi(db, shopId, orderId, by) {
  const { data: o } = await db.from("orders").select(COLS).eq("id", orderId).maybeSingle();
  if (!o || o.shop_id !== shopId || o.payment_mode !== "upi") return { error: "Order not found", status: 404 };
  if (o.upi_ok_at) return { error: `Already ticked as received (token #${o.token}).`, status: 409 };
  if (o.status === "handed_over") return { error: "Already handed over.", status: 409 };
  const { data: done, error } = await db.from("orders").update({ status: "cancelled", upi_checked_by: `✗ ${by40(by)}` })
    .eq("id", o.id).is("upi_ok_at", null).in("status", ["paid", "cancelled"]).select("id");
  if (error) return { error: "Could not save. Please try again.", status: 500 };
  if (o.status === "paid" && done?.length) await returnStock(db, o, `UPI not received ${by40(by)}`).catch(() => {});
  return { ok: true };
}

// Not ticked within 30 minutes and never handed over: cancelled (like a cash order nobody paid for).
export async function expireUpi(db, now = new Date()) {
  const cut = new Date(now.getTime() - UPI_WAIT_MIN * 60000).toISOString();
  const { data, error } = await db.from("orders").update({ status: "cancelled" })
    .eq("payment_mode", "upi").eq("status", "paid").is("upi_ok_at", null).lt("created_at", cut).select("id, shop_id, items");
  if (error) return 0;
  for (const o of data || []) await returnStock(db, o, "auto: UPI not checked").catch(() => {});
  return (data || []).length;
}
