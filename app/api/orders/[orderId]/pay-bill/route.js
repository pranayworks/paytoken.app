import { NextResponse } from "next/server";
import { limit } from "@/lib/rateLimit";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { isUuid } from "@/lib/format";
import { safeEqual } from "@/lib/secure";
import { startTablePay, testConfirm, shareOf } from "@/lib/tablePay";

export const dynamic = "force-dynamic";

// The customer pays the whole table bill from the table QR (from any order's token page at that table).
// body: { code, phone? }  → starts a payment
//       { code, testPay: paymentId } → TEST MODE ONLY: simulate the payment succeeding
export async function POST(req, { params }) {
  const limited = await limit(supabaseAdmin(), req, "paybill", { max: 40, windowSec: 600 });
  if (limited) return limited;
  const { orderId } = await params;
  const body = await req.json().catch(() => null);
  const code = body?.code;
  const fail = (error, status, codeName) => NextResponse.json({ error, code: codeName }, { status });
  if (!isUuid(orderId) || typeof code !== "string" || code.length > 64) return fail("Not found", 404, "notFound");

  const db = supabaseAdmin();
  const { data: order } = await db.from("orders").select("id, shop_id, access_code, payment_mode, session_id, status").eq("id", orderId).maybeSingle();
  if (!order || !safeEqual(order.access_code, code)) return fail("Not found", 404, "notFound");
  if (order.payment_mode !== "table" || !order.session_id) return fail("This order isn't on a table bill.", 400, "notTable");

  if (body?.testPay) {
    if (!isUuid(body.testPay)) return fail("Not found", 404, "notFound");
    const { data: pay } = await db.from("table_payments").select("id, session_id, mode, status, shops(payment_mode)").eq("id", body.testPay).maybeSingle();
    if (!pay || pay.session_id !== order.session_id) return fail("Not found", 404, "notFound");
    if (pay.mode !== "test" || pay.shops?.payment_mode !== "test") return fail("Test payments are switched off for this shop", 403, "noTest");
    if (pay.status === "awaiting") await testConfirm(pay);
    return NextResponse.json({ ok: true });
  }

  // Split bill: { share: "full" | "mine" | "equal", mine: [{ id, code }] (orders from this phone), people }
  const split = { share: body?.share, mine: body?.mine, people: body?.people };
  if (body?.quote) {
    // Just the amount for this choice, nothing started.
    const { data: session } = await db.from("table_sessions").select("id, status").eq("id", order.session_id).maybeSingle();
    if (!session || ["paid", "closed"].includes(session.status)) return fail("This table's bill is already paid.", 409, "tablePaid");
    const part = await shareOf(db, session, split);
    if (part.error) return fail(part.error, 409, part.code);
    return NextResponse.json({ amount: part.amount });
  }

  const site = (process.env.NEXT_PUBLIC_SITE_URL || new URL(req.url).origin).replace(/\/+$/, "");
  const r = await startTablePay({ order, phone: typeof body?.phone === "string" ? body.phone.trim() : "", site, split });
  if (r.error) return fail(r.error, r.status, r.code);
  return NextResponse.json(r.ok);
}
