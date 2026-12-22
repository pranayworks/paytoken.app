import { NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { shopUser } from "@/lib/accounts";
import { isUuid } from "@/lib/format";
import { cashCountAlert } from "@/lib/counterSweep";

export const dynamic = "force-dynamic";

// POST — a cash count was just saved: if it's short (or ₹100+ over), the owner gets an email at once.
export async function POST(req, { params }) {
  const { shopId } = await params;
  if (!isUuid(shopId)) return NextResponse.json({ error: "Invalid request" }, { status: 400 });
  const db = supabaseAdmin();
  const me = await shopUser(req, db, shopId, "id, name, owner_id");
  if (!me) return NextResponse.json({ error: "Please sign in again." }, { status: 401 });
  const { data: t } = await db.from("cash_tallies").select("id, opening, counted, expected_sales, difference, note, by_name, by_role, created_at")
    .eq("shop_id", shopId).order("created_at", { ascending: false }).limit(1).maybeSingle();
  if (!t || Date.now() - new Date(t.created_at).getTime() > 10 * 60000) return NextResponse.json({ ok: false });
  const sent = await cashCountAlert(db, me.shop, t).catch(() => false);
  return NextResponse.json({ ok: true, sent });
}
