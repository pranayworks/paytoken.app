import { NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { isUuid } from "@/lib/format";
import { safeEqual } from "@/lib/secure";
import { cashfreeAskFor } from "@/lib/shopGateway";
import { getCashfreeSession, cashfreeEnv } from "@/lib/cashfree";

export const dynamic = "force-dynamic";
const fail = (error, status = 400) => NextResponse.json({ error }, { status });

// "Try paying again": the same order (same amount, same token when paid), a fresh Cashfree payment screen.
// Only while Cashfree still has the order open; never for an order that is already paid.
export async function POST(req, { params }) {
  const { orderId } = await params;
  const code = new URL(req.url).searchParams.get("c");
  if (!isUuid(orderId) || !code) return fail("Not found", 404);
  const db = supabaseAdmin();
  const { data: o } = await db.from("orders").select("id, shop_id, status, payment_mode, access_code, amount").eq("id", orderId).maybeSingle();
  if (!o || !safeEqual(o.access_code, code)) return fail("Not found", 404);
  if (o.status !== "awaiting_payment" || o.payment_mode !== "cashfree") return fail("This order can't be paid again.", 409);
  try {
    const s = await cashfreeAskFor(db, o.shop_id, (c) => getCashfreeSession(o.id, c));
    if (s.status !== "ACTIVE" || !s.sessionId) return fail("This payment has expired. Please order again from the menu.", 410);
    if (Math.round(s.amount * 100) !== Math.round(Number(o.amount) * 100)) return fail("Please order again from the menu.", 409);
    return NextResponse.json({ paymentSessionId: s.sessionId, env: cashfreeEnv() });
  } catch {
    return fail("Online payment is not working right now. Please pay at the counter.", 503);
  }
}
