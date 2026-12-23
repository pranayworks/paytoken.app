import { NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { shopUser } from "@/lib/accounts";
import { isUuid } from "@/lib/format";
import { returnStock } from "@/lib/stock";

export const dynamic = "force-dynamic";

// POST — "Customer didn't come": an unpaid cash order is cancelled and counted as a no-show
// (a phone with 2 no-shows in a week can't place cash orders for a while).
export async function POST(req, { params }) {
  const { shopId, orderId } = await params;
  if (!isUuid(shopId) || !isUuid(orderId)) return NextResponse.json({ error: "Invalid request" }, { status: 400 });
  const db = supabaseAdmin();
  const me = await shopUser(req, db, shopId, "id, name, owner_id");
  if (!me) return NextResponse.json({ error: "Please sign in again." }, { status: 401 });
  const { data: o } = await db.from("orders").select("id, shop_id, token, items, status, payment_mode, cash_received_at").eq("id", orderId).eq("shop_id", shopId).maybeSingle();
  if (!o) return NextResponse.json({ error: "Order not found" }, { status: 404 });
  if (o.status !== "paid" || o.payment_mode !== "cash" || o.cash_received_at) return NextResponse.json({ error: `Token #${o.token} isn't an unpaid cash order.` }, { status: 409 });
  let { error } = await db.from("orders").update({ status: "cancelled", no_show: true }).eq("id", o.id).eq("status", "paid").is("cash_received_at", null);
  if (error) ({ error } = await db.from("orders").update({ status: "cancelled" }).eq("id", o.id).eq("status", "paid")); // before database update 043
  if (error) return NextResponse.json({ error: "Couldn't save. Please try again." }, { status: 500 });
  await returnStock(db, o, "didn't come").catch(() => {});
  return NextResponse.json({ ok: true, message: `Token #${o.token} cancelled: customer didn't come.` });
}
