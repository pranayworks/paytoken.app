import { NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { selectCompat } from "@/lib/dbCompat";
import { isUuid } from "@/lib/format";
import { loyaltyFor } from "@/lib/loyalty";

export const dynamic = "force-dynamic";

// GET ?phone=9876543210 → this phone's rewards progress at this shop: { every, count, freeNow, cap }.
// Only counts, never names or orders.
export async function GET(req, { params }) {
  const { shopId } = await params;
  const phone = new URL(req.url).searchParams.get("phone") || "";
  if (!isUuid(shopId) || !/^[6-9]\d{9}$/.test(phone)) return NextResponse.json({ error: "Invalid request" }, { status: 400 });
  const db = supabaseAdmin();
  const { data: shop } = await selectCompat((c) => db.from("shops").select(c).eq("id", shopId).maybeSingle(), "id, loyalty_every, loyalty_cap", ["loyalty_every", "loyalty_cap"]);
  if (!shop) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const l = await loyaltyFor(db, shop, phone).catch(() => null);
  if (!l) return NextResponse.json({ on: false }, { headers: { "Cache-Control": "no-store" } });
  return NextResponse.json({ on: true, every: l.every, count: l.count % l.every, freeNow: (l.count + 1) % l.every === 0, cap: l.cap }, { headers: { "Cache-Control": "no-store" } });
}
