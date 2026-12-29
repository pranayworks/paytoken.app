import { NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { isUuid } from "@/lib/format";
import { shopUser } from "@/lib/accounts";
import { selectCompat } from "@/lib/dbCompat";
import { indiaToday } from "@/lib/dates";

export const dynamic = "force-dynamic";

// GET → today's staff leaderboard, for everyone at the shop: [{ name, served, tips }] (no sales figures).
// "Served" = orders this person marked ready or handed over today. Tips go to whoever handed the order over.
export async function GET(req, { params }) {
  const { shopId } = await params;
  if (!isUuid(shopId)) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const db = supabaseAdmin();
  const me = await shopUser(req, db, shopId, "id, owner_id");
  if (!me) return NextResponse.json({ error: "Please sign in again." }, { status: 401 });
  const { data: orders, error } = await selectCompat(
    (c) => db.from("orders").select(c).eq("shop_id", shopId).eq("day", indiaToday()).in("status", ["paid", "handed_over"]).limit(5000),
    "id, ready_by, handed_by, tip", ["ready_by", "handed_by", "tip"]);
  if (error) return NextResponse.json({ rows: [] });
  const { data: team } = await db.from("shop_members").select("user_id, name").eq("shop_id", shopId).limit(200);
  if (!team?.length) return NextResponse.json({ rows: [] }); // no staff: nothing to rank
  const names = new Map((team || []).map((m) => [m.user_id, m.name || "Staff"]));
  let ownerName = "Owner";
  try { const { data: u } = await db.auth.admin.getUserById(me.shop.owner_id); ownerName = u?.user?.user_metadata?.name || "Owner"; } catch {}
  names.set(me.shop.owner_id, ownerName);
  const score = new Map();
  for (const o of orders || []) {
    const who = new Set([o.ready_by, o.handed_by].filter((x) => x && names.has(x)));
    for (const id of who) { const r = score.get(id) || { served: 0, tips: 0 }; r.served += 1; score.set(id, r); }
    if (o.handed_by && names.has(o.handed_by) && Number(o.tip) > 0) { const r = score.get(o.handed_by) || { served: 0, tips: 0 }; r.tips += Number(o.tip); score.set(o.handed_by, r); }
  }
  const rows = [...score].map(([id, r]) => ({ name: names.get(id), ...r })).sort((a, b) => b.served - a.served || b.tips - a.tips).slice(0, 10);
  return NextResponse.json({ rows }, { headers: { "Cache-Control": "no-store" } });
}
