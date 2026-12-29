import { NextResponse } from "next/server";
import { selectCompat } from "@/lib/dbCompat";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { shopUser } from "@/lib/accounts";
import { isUuid } from "@/lib/format";
import { invoicePdf } from "@/lib/invoice";
import { invoiceNo } from "@/lib/renewal";

export const dynamic = "force-dynamic";
const COLS = "id, shop_id, amount, paid_on, method, note, invoice_seq, period_from, period_to, kind";
const OPT = ["invoice_seq", "period_from", "period_to", "kind"];

// The owner's own Paytoken payments (what they paid Paytoken for the plan), newest first: GET → { bills: [...] }.
// GET ?id=<payment id> → that payment's PDF bill. Owner (or co-owner) only, and only this shop's payments.
export async function GET(req, { params }) {
  const { shopId } = await params;
  if (!isUuid(shopId)) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const db = supabaseAdmin();
  const me = await shopUser(req, db, shopId, "id, name, area, owner_id, owner_phone, plan_name");
  if (!me) return NextResponse.json({ error: "Please sign in again." }, { status: 401 });
  if (me.role !== "owner") return NextResponse.json({ error: "Only the shop owner can see Paytoken bills." }, { status: 403 });
  const id = new URL(req.url).searchParams.get("id");
  if (id) {
    if (!isUuid(id)) return NextResponse.json({ error: "Invalid bill" }, { status: 400 });
    const { data: payment } = await selectCompat((c) => db.from("client_payments").select(c).eq("id", id).eq("shop_id", shopId).maybeSingle(), COLS, OPT);
    if (!payment) return NextResponse.json({ error: "Bill not found" }, { status: 404 });
    if (payment.invoice_seq == null) return NextResponse.json({ error: "This bill isn't ready yet. Please ask Paytoken." }, { status: 400 });
    let ownerEmail = "";
    try { const { data } = await db.auth.admin.getUserById(me.shop.owner_id); ownerEmail = data?.user?.email || ""; } catch { /* optional */ }
    const bytes = await invoicePdf({ payment, shop: me.shop, ownerEmail });
    const file = `${invoiceNo(payment)}-${me.shop.name.replace(/[^a-zA-Z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40) || "shop"}.pdf`;
    return new Response(bytes, { headers: { "Content-Type": "application/pdf", "Content-Disposition": `attachment; filename="${file}"`, "Cache-Control": "no-store" } });
  }
  const { data, error } = await selectCompat((c) => db.from("client_payments").select(c).eq("shop_id", shopId).order("paid_on", { ascending: false }).limit(24), COLS, OPT);
  if (error) return NextResponse.json({ bills: [] });
  return NextResponse.json({
    bills: (data || []).map((p) => ({ id: p.id, amount: p.amount, paidOn: p.paid_on, from: p.period_from || null, to: p.period_to || null, method: p.method || "", no: p.invoice_seq != null ? invoiceNo(p) : "" })),
  }, { headers: { "Cache-Control": "no-store" } });
}
