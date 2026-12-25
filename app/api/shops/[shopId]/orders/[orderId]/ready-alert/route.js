import { NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { shopUser } from "@/lib/accounts";
import { isUuid } from "@/lib/format";
import { readyAlert } from "@/lib/push";

export const dynamic = "force-dynamic";

// POST — staff marked the order ready: buzz the customer's phone (if they turned alerts on).
export async function POST(req, { params }) {
  const { shopId, orderId } = await params;
  if (!isUuid(shopId) || !isUuid(orderId)) return NextResponse.json({ error: "Invalid request" }, { status: 400 });
  const db = supabaseAdmin();
  const me = await shopUser(req, db, shopId, "id, name, owner_id");
  if (!me) return NextResponse.json({ error: "Please sign in again." }, { status: 401 });
  const { data: o } = await db.from("orders").select("id, shop_id, ready_at, status").eq("id", orderId).eq("shop_id", shopId).maybeSingle();
  if (!o || !o.ready_at || o.status !== "paid") return NextResponse.json({ ok: false });
  const how = await readyAlert(db, orderId).catch(() => "none");
  return NextResponse.json({ ok: true, sent: how });
}
