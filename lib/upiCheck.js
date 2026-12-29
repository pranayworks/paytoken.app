import "server-only";
import { staffPush, alertStaffLater } from "@/lib/orderAlert";
import { UPI_WAIT_MIN, upiNote } from "@/lib/upiDirect";

// Staff phones: "💳 Check UPI ₹60 (Paytoken 4821)". Staff look at the soundbox / UPI app, then tap Received.
export function upiCheckAlert(db, shopId, { id, amount, code }) {
  return staffPush(db, shopId, {
    title: `💳 Check UPI: ₹${amount}`,
    body: `A customer paid ₹${amount} to your UPI ID with the note "${upiNote(code)}". Check your soundbox or UPI app, then tap Received.`,
    url: `/dashboard/${shopId}/kot`, tag: `upi-${id}`,
  });
}

const COLS = "id, shop_id, status, payment_mode, upi_code, upi_checked_by, amount, created_at, token";
// A customer who paid a bit late (after the 15 minutes) can still be confirmed for up to an hour.
const LATE_MIN = 60;

// Staff saw the money: the order is paid, the token is given and the kitchen is told.
export async function confirmUpi(db, shopId, orderId, by) {
  const { data: o } = await db.from("orders").select(COLS).eq("id", orderId).maybeSingle();
  if (!o || o.shop_id !== shopId || o.payment_mode !== "upi") return { error: "Order not found", status: 404 };
  if (o.status === "paid" || o.status === "handed_over") return { ok: true, token: o.token, already: true };
  const late = o.status === "cancelled" && !o.upi_checked_by && Date.now() - new Date(o.created_at).getTime() < LATE_MIN * 60000;
  if (o.status !== "awaiting_payment" && !late) return { error: "This UPI payment was already marked Not received.", status: 409 };
  if (late) {
    const { data: back } = await db.from("orders").update({ status: "awaiting_payment" }).eq("id", o.id).eq("status", "cancelled").is("upi_checked_by", null).select("id");
    if (!back?.length) return { error: "This order changed. Please refresh.", status: 409 };
  }
  const { data: token, error } = await db.rpc("mark_order_paid", { p_order_id: o.id, p_mode: "upi", p_ref: `UPI ${o.upi_code || ""} ✓ ${String(by || "").slice(0, 40)}`.trim() });
  if (error || !token) return { error: "Could not save. Please try again.", status: 500 };
  await db.from("orders").update({ upi_checked_by: `✓ ${String(by || "").slice(0, 60)}` }).eq("id", o.id);
  alertStaffLater(db, o.id);
  return { ok: true, token };
}

// Staff didn't get the money: the order is dropped and the customer is told to pay again or at the counter.
export async function rejectUpi(db, shopId, orderId, by) {
  const { data: o } = await db.from("orders").select(COLS).eq("id", orderId).maybeSingle();
  if (!o || o.shop_id !== shopId || o.payment_mode !== "upi") return { error: "Order not found", status: 404 };
  if (o.status === "paid" || o.status === "handed_over") return { error: `Already confirmed as received (token #${o.token}).`, status: 409 };
  const { error } = await db.from("orders").update({ status: "cancelled", upi_checked_by: `✗ ${String(by || "").slice(0, 60)}` }).eq("id", o.id).in("status", ["awaiting_payment", "cancelled"]);
  if (error) return { error: "Could not save. Please try again.", status: 500 };
  return { ok: true };
}

// Nobody confirmed within 15 minutes: dropped (staff can still confirm it for an hour if the money did come).
export async function expireUpi(db, now = new Date()) {
  const cut = new Date(now.getTime() - UPI_WAIT_MIN * 60000).toISOString();
  const { data, error } = await db.from("orders").update({ status: "cancelled" })
    .eq("payment_mode", "upi").eq("status", "awaiting_payment").lt("created_at", cut).select("id");
  return error ? 0 : (data || []).length;
}
