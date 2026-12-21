import { NextResponse } from "next/server";
import { limit } from "@/lib/rateLimit";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { isUuid } from "@/lib/format";
import { safeEqual, cleanText } from "@/lib/secure";

export const dynamic = "force-dynamic";

// 👍 / 👎 from the customer's phone. Only for paid orders, only once per order,
// and only with the secret code from that order's link.
export async function POST(req, { params }) {
  const limited = await limit(supabaseAdmin(), req, "feedback", { max: 10, windowSec: 600 });
  if (limited) return limited;
  const { orderId } = await params;
  const body = await req.json().catch(() => null);
  const rating = body?.rating;
  if (!isUuid(orderId) || typeof body?.code !== "string" || !["up", "down"].includes(rating)) {
    return NextResponse.json({ error: "Invalid feedback" }, { status: 400 });
  }
  const note = rating === "down" ? cleanText(body.note, 200) : "";

  const db = supabaseAdmin();
  const { data: order } = await db.from("orders").select("id, access_code, status, feedback").eq("id", orderId).maybeSingle();
  if (!order || !safeEqual(order.access_code, body.code)) return NextResponse.json({ error: "Not found" }, { status: 404 });
  if (!["paid", "handed_over"].includes(order.status)) return NextResponse.json({ error: "Only paid orders can be rated" }, { status: 409 });
  if (order.feedback) return NextResponse.json({ error: "Already rated" }, { status: 409 });

  // The "feedback is null" condition makes a second, simultaneous rating a no-op.
  const { data, error } = await db
    .from("orders")
    .update({ feedback: rating, feedback_note: note || null })
    .eq("id", orderId)
    .is("feedback", null)
    .select("id");
  if (error) return NextResponse.json({ error: "Could not save" }, { status: 500 });
  if (!data?.length) return NextResponse.json({ error: "Already rated" }, { status: 409 });
  return NextResponse.json({ ok: true });
}
