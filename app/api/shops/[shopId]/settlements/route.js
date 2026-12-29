import { NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { shopUser } from "@/lib/accounts";
import { isUuid, indiaToday } from "@/lib/format";
import { moneyCheck } from "@/lib/moneyCheck";
import { shopSettlements } from "@/lib/shopGateway";

export const dynamic = "force-dynamic";

// GET — "Where is my money?": UPI money collected today, and what Cashfree sent to the shop's bank in the last 7 days.
export async function GET(req, { params }) {
  const { shopId } = await params;
  if (!isUuid(shopId)) return NextResponse.json({ error: "Invalid request" }, { status: 400 });
  const db = supabaseAdmin();
  const me = await shopUser(req, db, shopId, "id, name, owner_id, payment_mode");
  if (!me) return NextResponse.json({ error: "Please sign in again." }, { status: 401 });
  if (!["owner", "manager"].includes(me.role)) return NextResponse.json({ error: "Only the owner or manager can see this." }, { status: 403 });
  const { data: today } = await db.from("orders").select("amount").eq("shop_id", shopId).eq("day", indiaToday()).eq("payment_mode", "cashfree").in("status", ["paid", "handed_over"]);
  const online = (today || []).reduce((n, o) => n + o.amount, 0);
  if (me.shop.payment_mode !== "cashfree") return NextResponse.json({ mode: me.shop.payment_mode, online, settlements: [], note: "notLive" });
  const to = new Date(), from = new Date(Date.now() - 7 * 86400000);
  try {
    const list = await shopSettlements(db, shopId, from.toISOString().replace(/\.\d+Z$/, "Z"), to.toISOString().replace(/\.\d+Z$/, "Z"));
    if (list === null) return NextResponse.json({ mode: "cashfree", online, settlements: [], note: "noAccount" });
    // Daily money check: yesterday's UPI collected vs what Cashfree says it collected and sent for that day.
    const yDay = new Date(`${indiaToday()}T12:00:00Z`); yDay.setUTCDate(yDay.getUTCDate() - 1);
    const y = yDay.toISOString().slice(0, 10);
    const { data: yo } = await db.from("orders").select("amount").eq("shop_id", shopId).eq("day", y).eq("payment_mode", "cashfree").in("status", ["paid", "handed_over"]);
    const { data: yw, error: ywErr } = await db.from("wallet_topups").select("amount, mode, paid_at").eq("shop_id", shopId).eq("status", "paid")
      .gte("paid_at", `${y}T00:00:00+05:30`).lt("paid_at", `${indiaToday()}T00:00:00+05:30`);
    const collected = (yo || []).reduce((n, o) => n + o.amount, 0) + (ywErr ? 0 : (yw || []).filter((t) => t.mode === "cashfree").reduce((n, t) => n + t.amount, 0));
    return NextResponse.json({ mode: "cashfree", online, settlements: list.slice(0, 10), check: moneyCheck(y, collected, list) }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return NextResponse.json({ mode: "cashfree", online, settlements: [], note: "cashfreeDown" });
  }
}
