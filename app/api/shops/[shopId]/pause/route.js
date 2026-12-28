import { NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { isUuid } from "@/lib/format";
import { shopUser } from "@/lib/accounts";
import { logActivity } from "@/lib/activity";

export const dynamic = "force-dynamic";
const fail = (error, status = 400) => NextResponse.json({ error }, { status });

// POST { qr?: boolean, upi?: boolean } — quick switches when something goes wrong (owner or manager):
//  qr: false  → QR ordering paused: customers see "Please order at the counter".
//  upi: false → cash only for now: customers can still order by QR and pay at the counter.
export async function POST(req, { params }) {
  const { shopId } = await params;
  if (!isUuid(shopId)) return fail("Not found", 404);
  const db = supabaseAdmin();
  const me = await shopUser(req, db, shopId).catch(() => null);
  if (!me) return fail("Please sign in again.", 401);
  if (!["owner", "manager"].includes(me.role)) return fail("Only the owner or manager can do this.", 403);
  const b = await req.json().catch(() => null);
  const patch = {};
  if (typeof b?.qr === "boolean") patch.accepting_orders = b.qr;
  if (typeof b?.upi === "boolean") patch.upi_paused = !b.upi;
  if (!Object.keys(patch).length) return fail("Nothing to change");
  const { error } = await db.from("shops").update(patch).eq("id", shopId);
  if (error) return fail(/upi_paused/.test(error.message || "") ? "Cash-only needs database update 056. Ask Paytoken to run it." : "Could not save. Please try again.", 503);
  await logActivity(db, null, { action: patch.accepting_orders === false ? "Shop paused QR orders" : patch.accepting_orders === true ? "Shop turned QR orders back on" : patch.upi_paused ? "Shop switched to cash only" : "Shop turned UPI back on", type: "client", id: shopId, name: me.shop.name, details: "" }).catch(() => {});
  return NextResponse.json({ ok: true, ...patch });
}
