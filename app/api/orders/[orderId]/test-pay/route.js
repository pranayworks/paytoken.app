import { NextResponse } from "next/server";
import { limit } from "@/lib/rateLimit";
import { randomBytes } from "node:crypto";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { isUuid } from "@/lib/format";
import { markPaid } from "@/lib/payments";
import { safeEqual } from "@/lib/secure";

export const dynamic = "force-dynamic";

// TEST MODE ONLY: simulates a successful payment. Refused for shops on live payments.
export async function POST(req, { params }) {
  const limited = await limit(supabaseAdmin(), req, "testpay", { max: 30, windowSec: 600 });
  if (limited) return limited;
  const { orderId } = await params;
  const body = await req.json().catch(() => null);
  const code = body?.code;
  if (!isUuid(orderId) || typeof code !== "string") return NextResponse.json({ error: "Not found" }, { status: 404 });

  const db = supabaseAdmin();
  const { data: order } = await db
    .from("orders")
    .select("id, access_code, payment_mode, status, token, shops(payment_mode)")
    .eq("id", orderId)
    .maybeSingle();
  if (!order || !safeEqual(order.access_code, code)) return NextResponse.json({ error: "Not found" }, { status: 404 });
  if (order.payment_mode !== "test" || order.shops?.payment_mode !== "test") {
    return NextResponse.json({ error: "Test payments are switched off for this shop" }, { status: 403 });
  }

  const token = await markPaid(order.id, "test", "TEST-" + randomBytes(4).toString("hex").toUpperCase());
  return NextResponse.json({ token });
}
