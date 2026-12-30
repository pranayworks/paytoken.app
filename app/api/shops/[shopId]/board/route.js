import { NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { selectCompat } from "@/lib/dbCompat";
import { isUuid, indiaToday, todayOrNight } from "@/lib/format";

export const dynamic = "force-dynamic";

// The "Now serving" screen: today's token numbers only (ready / being made). No names, items or amounts.
export async function GET(req, { params }) {
  const { shopId } = await params;
  if (!isUuid(shopId)) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const db = supabaseAdmin();
  const { data: shop } = await selectCompat((c) => db.from("shops").select(c).eq("id", shopId).maybeSingle(), "id, name, ready_step", ["ready_step"]);
  if (!shop) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const { data: rows } = await selectCompat((c) => db.from("orders").select(c).eq("shop_id", shopId).or(todayOrNight()).eq("status", "paid").order("token").limit(300),
    "token, ready_at, pickup_at, table_no", ["pickup_at", "table_no"]);
  const soon = Date.now() + 20 * 60000;
  // Canteen mode (no "ready" step): every paid token is ready to collect.
  const live = (rows || []).filter((o) => o.token && !o.table_no && !(o.pickup_at && new Date(o.pickup_at).getTime() > soon))
    .map((o) => (shop.ready_step === false && !o.ready_at ? { ...o, ready_at: new Date(0).toISOString() } : o));
  return NextResponse.json({
    name: shop.name,
    ready: live.filter((o) => o.ready_at).sort((a, b) => new Date(b.ready_at) - new Date(a.ready_at)).map((o) => o.token).slice(0, 12),
    making: live.filter((o) => !o.ready_at).map((o) => o.token).slice(0, 30),
  }, { headers: { "Cache-Control": "public, max-age=0, s-maxage=2" } });
}
