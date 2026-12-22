import { NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { isUuid } from "@/lib/format";
import { safeEqual } from "@/lib/secure";
import { cleanSub } from "@/lib/push";

export const dynamic = "force-dynamic";

// POST { code, sub } — the customer turned on "alert me when ready": save where to send it (this order only).
export async function POST(req, { params }) {
  const { orderId } = await params;
  const b = await req.json().catch(() => ({}));
  const sub = cleanSub(b?.sub);
  if (!isUuid(orderId) || typeof b?.code !== "string" || b.code.length > 64 || !sub) return NextResponse.json({ error: "Invalid request" }, { status: 400 });
  const db = supabaseAdmin();
  const { data: o } = await db.from("orders").select("id, access_code, status").eq("id", orderId).maybeSingle();
  if (!o || !safeEqual(o.access_code, b.code)) return NextResponse.json({ error: "Not found" }, { status: 404 });
  if (o.status !== "paid") return NextResponse.json({ error: "This order is finished." }, { status: 409 });
  const { error } = await db.from("orders").update({ push_sub: sub }).eq("id", orderId);
  if (error) return NextResponse.json({ error: "Alerts need the latest database update." }, { status: 503 });
  return NextResponse.json({ ok: true });
}
