import { NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { isUuid } from "@/lib/format";
import { safeEqual } from "@/lib/secure";
import { cashfreeRefundFor } from "@/lib/shopGateway";
import { returnStock } from "@/lib/stock";

export const dynamic = "force-dynamic";
const fail = (error, status = 400, code = "") => NextResponse.json({ error, ...(code ? { code } : {}) }, { status });
const WINDOW_MS = 75000; // 1 minute on the screen, plus a little for slow networks

// POST { code } — the customer cancels within a minute of paying, before the kitchen marks it ready.
// Paid online → the full amount goes back to their UPI / card. Cash not yet paid → simply cancelled.
export async function POST(req, { params }) {
  const { orderId } = await params;
  const b = await req.json().catch(() => ({}));
  if (!isUuid(orderId) || typeof b?.code !== "string" || b.code.length > 64) return fail("Not found", 404);
  const db = supabaseAdmin();
  const { data: o, error } = await db.from("orders").select("id, shop_id, token, items, amount, status, payment_mode, cash_received_at, ready_at, paid_at, table_no, session_id, access_code, refunded_amount, refunds, discount").eq("id", orderId).maybeSingle();
  if (error) return fail("Please try again.", 503);
  if (!o || !safeEqual(o.access_code, b.code)) return fail("Not found", 404);
  if (o.status !== "paid") return fail("This order can't be cancelled now.", 409, "tooLate");
  if (o.ready_at) return fail("Your order is already ready. Please collect it, or talk to the counter.", 409, "tooLate");
  if (!o.paid_at || Date.now() - new Date(o.paid_at).getTime() > WINDOW_MS) return fail("The 1 minute to cancel is over. Please talk to the counter.", 409, "tooLate");
  if (o.table_no || o.session_id) return fail("Please tell the staff to cancel a table order.", 409, "tooLate");
  const online = o.payment_mode === "cashfree";
  const ok = online || o.payment_mode === "test" || o.payment_mode === "wallet" || (o.payment_mode === "cash" && !o.cash_received_at);
  if (!ok || (o.discount > 0 && o.amount === 0)) return fail("Please talk to the counter to cancel this order.", 409, "tooLate");

  let how = o.payment_mode === "test" ? "test" : o.payment_mode === "wallet" ? "wallet" : online ? "online" : "unpaid", id = "", ref = "", status = "";
  // Paid from the wallet: the money goes straight back into the wallet.
  if (how === "wallet" && o.amount > 0) {
    const { data: wr, error: wrErr } = await db.rpc("wallet_refund", { p_order: o.id, p_amount: o.amount, p_by: null, p_by_name: "customer cancelled" });
    if (wrErr || !wr?.ok) return fail("We couldn't cancel right now. Please show this screen at the counter.", 502, "refundFailed");
  }
  if (online && o.amount > 0) {
    try {
      id = `PT${o.id.replace(/-/g, "").slice(0, 16)}C`;
      const r = await cashfreeRefundFor(db, o.shop_id, o.id, { amount: o.amount, refundId: id, note: "Cancelled by customer" });
      ref = r.ref || ""; status = r.status;
    } catch {
      return fail("We couldn't cancel online right now. Please show this screen at the counter.", 502, "refundFailed");
    }
  }
  const entry = { at: new Date().toISOString(), by: "customer", role: "customer", items: (o.items || []).filter((i) => i.qty > 0).map((i) => ({ name: i.name, qty: i.qty, amount: i.qty * i.price })), amount: o.amount, how, id, ref, status };
  const { error: upErr } = await db.from("orders").update({
    status: "cancelled", refunded_amount: (o.refunded_amount || 0) + o.amount, refunds: [...(Array.isArray(o.refunds) ? o.refunds : []), entry],
  }).eq("id", o.id).eq("status", "paid").is("ready_at", null);
  if (upErr) return fail(how === "online" ? "Your money is being refunded, but the order didn't update. Please show this screen at the counter." : "Couldn't cancel. Please try again.", 500);
  await returnStock(db, o, "customer cancelled").catch(() => {});
  return NextResponse.json({ ok: true, how, amount: o.amount });
}
