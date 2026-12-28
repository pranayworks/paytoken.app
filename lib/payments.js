import "server-only";
import { after } from "next/server";
import { alertStaffLater } from "@/lib/orderAlert";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { getPaymentStatus } from "@/lib/phonepe";
import { cashfreeStatusFor } from "@/lib/shopGateway";

// Marks an order paid and returns its token. Safe to call twice: the database
// function only gives a token the first time.
export async function markPaid(orderId, mode, ref) {
  const db = supabaseAdmin();
  const { data, error } = await db.rpc("mark_order_paid", { p_order_id: orderId, p_mode: mode, p_ref: ref });
  if (error) throw error;
  alertStaffLater(db, orderId, after); // buzz the staff phones: new paid order
  return data;
}

// Confirms a payment with the gateway itself (never trusts the redirect or the
// webhook body alone) and checks the amount before giving a token.
export async function confirmPayment(order) {
  if (order.status !== "awaiting_payment") return order.token;

  if (order.payment_mode === "cashfree") {
    const s = await cashfreeStatusFor(supabaseAdmin(), order.shop_id, order.id);
    if (s.status !== "PAID") return null;
    if (Math.round(s.amount * 100) !== order.amount * 100) throw new Error("Paid amount does not match the order");
    return markPaid(order.id, "cashfree", s.ref ? `CF-${s.ref}` : "CASHFREE");
  }

  if (order.payment_mode === "phonepe") {
    const s = await getPaymentStatus(order.id);
    if (s.state !== "COMPLETED") return null;
    if (s.amountPaise !== order.amount * 100) throw new Error("Paid amount does not match the order");
    return markPaid(order.id, "phonepe", s.transactionId);
  }

  return null;
}
