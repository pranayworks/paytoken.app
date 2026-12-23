import { NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { shopUser } from "@/lib/accounts";
import { isUuid, indiaToday } from "@/lib/format";
import { changeStock } from "@/lib/stock";

export const dynamic = "force-dynamic";
const fail = (error, status = 400) => NextResponse.json({ error }, { status });

// GET ?day=YYYY-MM-DD → the stock book for a day: every item, with added / sold / returned / left,
// whether today's stock was entered yet, and items running low.
export async function GET(req, { params }) {
  const { shopId } = await params;
  if (!isUuid(shopId)) return fail("Invalid request");
  const db = supabaseAdmin();
  const me = await shopUser(req, db, shopId, "id, name, owner_id");
  if (!me) return fail("Please sign in again.", 401);
  const q = new URL(req.url).searchParams.get("day");
  const today = indiaToday();
  const day = /^\d{4}-\d{2}-\d{2}$/.test(q || "") ? q : today;
  const [{ data: items, error }, { data: moves }] = await Promise.all([
    db.from("menu_items").select("id, name, category, price, stock, available, low_at, sort_order").eq("shop_id", shopId).order("sort_order"),
    db.from("stock_moves").select("item_id, item_name, kind, qty, after, by_name, at").eq("shop_id", shopId).eq("day", day).order("at"),
  ]);
  if (error) return fail("Could not load stock.", 500);
  if (!moves && day === today) return NextResponse.json({ items: items || [], moves: [], needs045: true });
  const sum = {};
  for (const m of moves || []) {
    const s = (sum[m.item_id || m.item_name] ||= { added: 0, sold: 0, returned: 0, counted: null });
    if (m.kind === "add") s.added += m.qty; else if (m.kind === "sale") s.sold += m.qty; else if (m.kind === "return") s.returned += m.qty; else s.counted = m.qty;
  }
  const entered = (moves || []).some((m) => m.kind === "add" || m.kind === "count");
  return NextResponse.json({
    day, today: day === today, entered,
    items: (items || []).map((i) => ({ ...i, day: sum[i.id] || { added: 0, sold: 0, returned: 0, counted: null } })),
    moves: (moves || []).slice(-100).reverse(),
    low: (items || []).filter((i) => i.stock !== null && i.stock <= (i.low_at ?? 2)).map((i) => ({ id: i.id, name: i.name, stock: i.stock })),
  }, { headers: { "Cache-Control": "no-store" } });
}

// POST { itemId, add } → "10 more came in" · { itemId, count } → "exactly 12 now" · { itemId, stop: true } → stop tracking
// · { itemId, lowAt } → alert when this many are left. Any staff can enter stock; only owner/manager change settings.
export async function POST(req, { params }) {
  const { shopId } = await params;
  if (!isUuid(shopId)) return fail("Invalid request");
  const db = supabaseAdmin();
  const me = await shopUser(req, db, shopId, "id, name, owner_id");
  if (!me) return fail("Please sign in again.", 401);
  const b = await req.json().catch(() => ({}));
  if (!isUuid(b?.itemId)) return fail("Pick an item.");
  const by = me.user.email?.endsWith("@staff.paytoken.app") ? `📱 ${me.user.email.split("@")[0]} (${me.role})` : me.user.email || me.role;
  if (b.stop === true || b.lowAt !== undefined) {
    if (!["owner", "manager"].includes(me.role)) return fail("Ask the owner to change stock settings.", 403);
    const patch = b.stop === true ? { stock: null, low_alerted_at: null } : { low_at: Math.max(0, Math.min(1000, parseInt(b.lowAt, 10) || 0)), low_alerted_at: null };
    const { error } = await db.from("menu_items").update(patch).eq("id", b.itemId).eq("shop_id", shopId);
    return error ? fail("Could not save. Please try again.", 500) : NextResponse.json({ ok: true });
  }
  const add = b.add !== undefined ? Number(b.add) : undefined, count = b.count !== undefined ? Number(b.count) : undefined;
  if (add !== undefined && !(Number.isInteger(add) && add >= 1 && add <= 10000)) return fail("Enter how many came in (1 to 10000).");
  if (count !== undefined && !(Number.isInteger(count) && count >= 0 && count <= 100000)) return fail("Enter the count (0 or more).");
  if (add === undefined && count === undefined) return fail("Enter a number.");
  const r = await changeStock(db, shopId, b.itemId, { add, count, by });
  if (r.error) return fail(r.error, r.status);
  return NextResponse.json(r);
}
