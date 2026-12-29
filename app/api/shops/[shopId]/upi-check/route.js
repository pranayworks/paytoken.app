import { NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { isUuid } from "@/lib/format";
import { shopUser } from "@/lib/accounts";
import { confirmUpi, rejectUpi } from "@/lib/upiCheck";

export const dynamic = "force-dynamic";
const fail = (error, status = 400) => NextResponse.json({ error }, { status });
const who = (u) => (u?.email?.endsWith("@staff.paytoken.app") ? `📱 ${u.email.split("@")[0]}` : u?.email || "");

// POST { orderId, received: true | false } — any staff member at this shop.
export async function POST(req, { params }) {
  const { shopId } = await params;
  if (!isUuid(shopId)) return fail("Not found", 404);
  const b = await req.json().catch(() => null);
  if (!isUuid(b?.orderId) || typeof b?.received !== "boolean") return fail("Invalid request");
  const db = supabaseAdmin();
  const me = await shopUser(req, db, shopId).catch(() => null);
  if (!me) return fail("Please sign in again.", 401);
  const r = b.received ? await confirmUpi(db, shopId, b.orderId, who(me.user)) : await rejectUpi(db, shopId, b.orderId, who(me.user));
  if (r.error) return fail(r.error, r.status || 400);
  return NextResponse.json(r);
}
