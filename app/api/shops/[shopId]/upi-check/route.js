import { NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { isUuid } from "@/lib/format";
import { shopUser } from "@/lib/accounts";
import { confirmUpi, rejectUpi } from "@/lib/upiCheck";
import { UPI_WAIT_MIN } from "@/lib/upiDirect";

export const dynamic = "force-dynamic";
const fail = (error, status = 400) => NextResponse.json({ error }, { status });
const who = (u) => (u?.email?.endsWith("@staff.paytoken.app") ? `📱 ${u.email.split("@")[0]}` : u?.email || "");

// GET → UPI payments waiting for staff to check: [{ id, amount, code, items, created_at, late }]
// (late = past the 15 minutes and dropped, but can still be confirmed if the money came).
export async function GET(req, { params }) {
  const { shopId } = await params;
  if (!isUuid(shopId)) return fail("Not found", 404);
  const db = supabaseAdmin();
  const me = await shopUser(req, db, shopId).catch(() => null);
  if (!me) return fail("Please sign in again.", 401);
  const since = new Date(Date.now() - 60 * 60000).toISOString();
  const { data, error } = await db.from("orders").select("id, amount, upi_code, items, created_at, status, upi_checked_by, table_no")
    .eq("shop_id", shopId).eq("payment_mode", "upi").in("status", ["awaiting_payment", "cancelled"]).gte("created_at", since)
    .order("created_at", { ascending: true }).limit(30);
  if (error) return NextResponse.json({ checks: [], missing: true });
  const cut = Date.now() - UPI_WAIT_MIN * 60000;
  const checks = (data || []).filter((o) => o.status === "awaiting_payment" || !o.upi_checked_by)
    .map((o) => ({ id: o.id, amount: o.amount, code: o.upi_code, table: o.table_no || null, created_at: o.created_at,
      late: o.status === "cancelled" || new Date(o.created_at).getTime() < cut,
      items: (o.items || []).map((i) => `${i.qty}× ${i.name}`).join(", ").slice(0, 200) }));
  // Late ones only show for the first 30 minutes after they drop, so the list stays short.
  return NextResponse.json({ checks: checks.filter((c) => !c.late || Date.now() - new Date(c.created_at).getTime() < (UPI_WAIT_MIN + 30) * 60000) }, { headers: { "Cache-Control": "no-store" } });
}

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
