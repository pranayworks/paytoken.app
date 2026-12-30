import { NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { isUuid } from "@/lib/format";
import { shopUser } from "@/lib/accounts";
import { cleanOffer } from "@/lib/offers";

export const dynamic = "force-dynamic";
const fail = (error, status = 400) => NextResponse.json({ error }, { status });
const missing = (e) => /shop_offers|does not exist|schema cache/i.test(String(e?.message || ""));
const COLS = "id, name, note, kind, value, min_bill, max_off, buy, get, item_ids, starts_at, ends_at, daily_from, daily_to, days, theme, active, stack, created_at";

async function me(req, shopId) {
  if (!isUuid(shopId)) return null;
  const db = supabaseAdmin();
  const u = await shopUser(req, db, shopId);
  if (!u || !["owner", "manager"].includes(u.role)) return null;
  return { db, u };
}

// GET: all this shop's offers (newest first) for Settings.
export async function GET(req, { params }) {
  const { shopId } = await params;
  const m = await me(req, shopId);
  if (!m) return fail("Not allowed", 403);
  const { data, error } = await m.db.from("shop_offers").select(COLS).eq("shop_id", shopId).order("created_at", { ascending: false }).limit(100);
  if (error) return NextResponse.json({ offers: [], ready: !missing(error) });
  return NextResponse.json({ offers: data || [], ready: true });
}

// POST { action: "save", id?, offer } | { action: "toggle", id, active } | { action: "delete", id }
export async function POST(req, { params }) {
  const { shopId } = await params;
  const m = await me(req, shopId);
  if (!m) return fail("Not allowed", 403);
  const b = await req.json().catch(() => null);
  if (!b) return fail("Invalid request");
  const { db } = m;
  if (b.action === "delete" || b.action === "toggle") {
    if (!isUuid(b.id)) return fail("Invalid request");
    const q = b.action === "delete" ? db.from("shop_offers").delete() : db.from("shop_offers").update({ active: b.active === true, updated_at: new Date().toISOString() });
    const { error } = await q.eq("id", b.id).eq("shop_id", shopId);
    if (error) return fail(missing(error) ? "Run database update 071 first." : "Could not save.", 500);
    return NextResponse.json({ ok: true });
  }
  if (b.action !== "save") return fail("Invalid request");
  const { data: menu } = await db.from("menu_items").select("id").eq("shop_id", shopId).limit(2000);
  const chk = cleanOffer(b.offer, new Set((menu || []).map((x) => String(x.id))));
  if (!chk.ok) return fail(chk.error);
  if (b.id) {
    if (!isUuid(b.id)) return fail("Invalid request");
    const { error } = await db.from("shop_offers").update({ ...chk.row, updated_at: new Date().toISOString() }).eq("id", b.id).eq("shop_id", shopId);
    if (error) return fail(missing(error) ? "Run database update 071 first." : "Could not save.", 500);
    return NextResponse.json({ ok: true, id: b.id });
  }
  const { count } = await db.from("shop_offers").select("id", { count: "exact", head: true }).eq("shop_id", shopId);
  if ((count || 0) >= 100) return fail("You have 100 offers. Delete old ones first.");
  const { data, error } = await db.from("shop_offers").insert({ shop_id: shopId, ...chk.row }).select("id").single();
  if (error) return fail(missing(error) ? "Run database update 071 first." : "Could not save.", 500);
  return NextResponse.json({ ok: true, id: data.id });
}
