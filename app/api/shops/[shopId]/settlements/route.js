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
    // One Cashfree account can serve several shops of the same owner (same keys pasted in each). Cashfree then pays
    // them out together, so the check adds up every shop that uses the same App ID.
    const { data: gw } = await db.from("shop_gateways").select("client_id").eq("shop_id", shopId).maybeSingle();
    let ids = [shopId], shared = [];
    if (gw?.client_id) {
      const { data: same } = await db.from("shop_gateways").select("shop_id").eq("client_id", gw.client_id).limit(50);
      const others = (same || []).map((r) => r.shop_id).filter((id) => id && id !== shopId);
      if (others.length) {
        const { data: named } = await db.from("shops").select("id, name").in("id", others);
        ids = [shopId, ...others];
        shared = (named || []).map((x) => x.name);
      }
    }
    const { data: yo } = await db.from("orders").select("amount").in("shop_id", ids).eq("day", y).eq("payment_mode", "cashfree").in("status", ["paid", "handed_over"]);
    const { data: yw, error: ywErr } = await db.from("wallet_topups").select("amount, mode, paid_at").in("shop_id", ids).eq("status", "paid")
      .gte("paid_at", `${y}T00:00:00+05:30`).lt("paid_at", `${indiaToday()}T00:00:00+05:30`);
    const collected = (yo || []).reduce((n, o) => n + o.amount, 0) + (ywErr ? 0 : (yw || []).filter((t) => t.mode === "cashfree").reduce((n, t) => n + t.amount, 0));
    return NextResponse.json({ mode: "cashfree", online, settlements: list.slice(0, 10), check: { ...moneyCheck(y, collected, list), shared } }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return NextResponse.json({ mode: "cashfree", online, settlements: [], note: "cashfreeDown" });
  }
}
