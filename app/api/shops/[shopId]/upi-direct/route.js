import { NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { isUuid } from "@/lib/format";
import { shopUser } from "@/lib/accounts";
import { logActivity } from "@/lib/activity";
import { cleanVpa, isVpa } from "@/lib/upiDirect";

export const dynamic = "force-dynamic";
const fail = (error, status = 400, code = "") => NextResponse.json({ error, code }, { status });

// POST { on: boolean, vpa?: "ravitea@ybl", payee?: "Ravi Tea Stall" } — owner only: where customers' UPI money goes.
export async function POST(req, { params }) {
  const { shopId } = await params;
  if (!isUuid(shopId)) return fail("Not found", 404);
  const db = supabaseAdmin();
  const me = await shopUser(req, db, shopId).catch(() => null);
  if (!me) return fail("Please sign in again.", 401);
  if (me.role !== "owner") return fail("Only the shop owner can change where UPI money goes.", 403);
  const b = await req.json().catch(() => null);
  if (typeof b?.on !== "boolean") return fail("Invalid request");
  const patch = { upi_direct: b.on };
  if (b.vpa !== undefined) {
    const vpa = cleanVpa(b.vpa);
    if (vpa && !isVpa(vpa)) return fail("That doesn't look like a UPI ID. It looks like name@bank, e.g. ravitea@ybl.", 400, "badVpa");
    patch.upi_vpa = vpa;
  }
  if (b.payee !== undefined) patch.upi_payee = String(b.payee || "").replace(/[^\p{L}\p{N} .&'-]/gu, "").trim().slice(0, 60);
  let vpaNow = patch.upi_vpa;
  if (vpaNow === undefined) {
    const { data: cur, error: curErr } = await db.from("shops").select("upi_vpa").eq("id", shopId).maybeSingle();
    if (curErr) return fail("This needs database update 062. Ask Paytoken to run it.", 503, "missing");
    vpaNow = cur?.upi_vpa || "";
  }
  if (b.on && !isVpa(vpaNow)) return fail("Type your UPI ID first.", 400, "badVpa");
  const { error } = await db.from("shops").update(patch).eq("id", shopId);
  if (error) return fail(/upi_/.test(error.message || "") ? "This needs database update 062. Ask Paytoken to run it." : "Could not save. Please try again.", 503, "missing");
  await logActivity(db, null, { action: b.on ? "Shop turned on its own UPI ID" : "Shop turned off its own UPI ID", type: "client", id: shopId, name: me.shop.name, details: b.on ? vpaNow : "" }).catch(() => {});
  return NextResponse.json({ ok: true, ...patch });
}
