import { NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { verifyCashfreeSignature, fromCashfreeOrderId } from "@/lib/cashfree";
import { confirmPayment } from "@/lib/payments";
import { confirmTablePayment } from "@/lib/tablePay";
import { getGateway, credsOf } from "@/lib/shopGateway";
import { confirmPlanOrder } from "@/lib/planPay";
import { confirmTopup } from "@/lib/wallet";

export const dynamic = "force-dynamic";

// Cashfree calls this when a payment succeeds or fails. We check the signature,
// then ask Cashfree for the real order status before giving a token.
export async function POST(req) {
  const raw = await req.text();
  const ts = req.headers.get("x-webhook-timestamp");
  const sig = req.headers.get("x-webhook-signature");
  let body = null;
  try { body = JSON.parse(raw); } catch {}
  const orderId = fromCashfreeOrderId(body?.data?.order?.order_id);
  // Signed by Paytoken's own account, or by the shop's own account that took this payment.
  let ok = verifyCashfreeSignature(raw, ts, sig);
  if (!ok && orderId) {
    const db = supabaseAdmin();
    const { data: o } = await db.from("orders").select("shop_id").eq("id", orderId).maybeSingle();
    const shopId = o?.shop_id || (await db.from("table_payments").select("shop_id").eq("id", orderId).maybeSingle()).data?.shop_id
      || (await db.from("wallet_topups").select("shop_id").eq("id", orderId).maybeSingle()).data?.shop_id;
    const row = shopId ? await getGateway(db, shopId) : null;
    if (row) { try { ok = verifyCashfreeSignature(raw, ts, sig, credsOf(row).secret); } catch {} }
  }
  if (!ok) return NextResponse.json({ error: "Invalid signature" }, { status: 401 });
  if (!body || !orderId) return NextResponse.json({ ok: true }); // not one of ours (or a test ping)

  const { data: order } = await supabaseAdmin()
    .from("orders")
    .select("id, shop_id, status, token, amount, payment_mode")
    .eq("id", orderId)
    .maybeSingle();
  if (!order) {
    // Not a food order: maybe a table bill paid from the table QR.
    const { data: pay } = await supabaseAdmin().from("table_payments").select("id, shop_id, amount, mode, status").eq("id", orderId).maybeSingle();
    if (!pay) {
      // Not a table bill either: maybe a shop paying its Paytoken plan ("Pay now").
      const { data: po } = await supabaseAdmin().from("plan_orders").select("id, shop_id, amount, months, status").eq("id", orderId).maybeSingle();
      if (!po) {
        // A wallet top-up: credit the wallet once the money is confirmed with Cashfree.
        const { data: wt } = await supabaseAdmin().from("wallet_topups").select("id, shop_id, wallet_id, amount, bonus, mode, status").eq("id", orderId).maybeSingle();
        if (!wt) return NextResponse.json({ ok: true });
        try { await confirmTopup(supabaseAdmin(), wt); } catch { return NextResponse.json({ error: "Could not confirm" }, { status: 500 }); }
        return NextResponse.json({ ok: true });
      }
      try { await confirmPlanOrder(supabaseAdmin(), po); } catch { return NextResponse.json({ error: "Could not confirm" }, { status: 500 }); }
      return NextResponse.json({ ok: true });
    }
    if (pay.mode !== "cashfree") return NextResponse.json({ ok: true });
    try { await confirmTablePayment(pay); } catch { return NextResponse.json({ error: "Could not confirm" }, { status: 500 }); }
    return NextResponse.json({ ok: true });
  }
  if (order.payment_mode !== "cashfree") return NextResponse.json({ ok: true });

  try {
    await confirmPayment(order);
  } catch {
    return NextResponse.json({ error: "Could not confirm" }, { status: 500 }); // Cashfree retries
  }
  return NextResponse.json({ ok: true });
}
