import { NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { isUuid } from "@/lib/format";
import { safeEqual } from "@/lib/secure";
import { upiLinks } from "@/lib/cashfree";
import { setUpiDirect, upiDirectOff } from "@/lib/shopGateway";

export const dynamic = "force-dynamic";

// POST { code, sessionId } — UPI app links (GPay, PhonePe, Paytm…) for this order, so the customer pays in their
// UPI app directly. If this fails, the page falls back to Cashfree's normal payment page.
export async function POST(req, { params }) {
  const { orderId } = await params;
  const b = await req.json().catch(() => ({}));
  if (!isUuid(orderId) || typeof b?.code !== "string" || b.code.length > 64 || typeof b?.sessionId !== "string" || b.sessionId.length > 500) {
    return NextResponse.json({ error: "Invalid request" }, { status: 400 });
  }
  const db = supabaseAdmin();
  const { data: o } = await db.from("orders").select("id, shop_id, access_code, status, payment_mode").eq("id", orderId).maybeSingle();
  if (!o || !safeEqual(o.access_code, b.code)) return NextResponse.json({ error: "Not found" }, { status: 404 });
  if (o.status !== "awaiting_payment" || o.payment_mode !== "cashfree") return NextResponse.json({ error: "Already paid" }, { status: 409 });
  if (await upiDirectOff(db, o.shop_id)) return NextResponse.json({ error: "fallback" }, { status: 502 }); // known: Cashfree won't give links
  try {
    return NextResponse.json({ links: await upiLinks(b.sessionId) }, { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    if (e?.issue === "s2s" || e?.issue === "account") await setUpiDirect(db, o.shop_id, false); // next customers skip this step
    return NextResponse.json({ error: "fallback" }, { status: 502 });
  }
}
