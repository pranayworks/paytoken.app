import { NextResponse } from "next/server";
import { KYC_BUCKET } from "@/lib/kyc";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { isPlatformAdmin } from "@/lib/admin";
import { isUuid } from "@/lib/format";
import { logActivity } from "@/lib/activity";

export const dynamic = "force-dynamic";
export const maxDuration = 60;
const BUCKET = "menu-photos";

// Paytoken team: delete a shop's data (it left, or asked to be erased). Body: { shopId, confirm: "<shop name>" }.
// Keeps only its payments to Paytoken (invoices) and its signed agreement, which the law requires us to keep.
export async function POST(req) {
  const admin = await isPlatformAdmin(req);
  if (!admin) return NextResponse.json({ error: "Not allowed" }, { status: 403 });
  const body = await req.json().catch(() => null);
  const shopId = body?.shopId;
  if (!isUuid(shopId)) return NextResponse.json({ error: "Invalid request" }, { status: 400 });
  const db = supabaseAdmin();
  const { data: shop } = await db.from("shops").select("id, name, autopay_status").eq("id", shopId).maybeSingle();
  if (!shop) return NextResponse.json({ error: "Shop not found" }, { status: 404 });
  if (String(body?.confirm || "").trim().toLowerCase() !== shop.name.trim().toLowerCase()) {
    return NextResponse.json({ error: "Type the shop's exact name to confirm." }, { status: 400 });
  }
  if (shop.autopay_status === "ACTIVE") return NextResponse.json({ error: "Cancel this shop's AutoPay first, so it isn't charged again." }, { status: 409 });
  // Customers' wallet money must be given back before a shop's data is deleted.
  const { data: held, error: wErr } = await db.from("wallets").select("id, balance").eq("shop_id", shopId).gt("balance", 0).limit(1000);
  if (!wErr && held?.length) {
    let owed = 0;
    for (const w of held) { const { data: r } = await db.rpc("wallet_refundable", { p_wallet: w.id }); owed += Number(r?.refundable || 0); }
    if (owed > 0) return NextResponse.json({ error: `Customers still have ₹${owed.toLocaleString("en-IN")} in this shop's wallet. Use "Shop leaving → Give everyone their money back" first.` }, { status: 409 });
  }

  // Food photos first (files can only be removed through the storage API).
  let photos = 0;
  try {
    const bucket = db.storage.from(BUCKET);
    for (let round = 0; round < 50; round++) {
      const { data: files } = await bucket.list(shopId, { limit: 1000 });
      if (!files?.length) break;
      const paths = files.map((f) => `${shopId}/${f.name}`);
      const { error } = await bucket.remove(paths);
      if (error) break;
      photos += paths.length;
      if (files.length < 1000) break;
    }
  } catch { /* the data below is still deleted; photos can be removed in Supabase Storage */ }

  // Owner verification photos go too; the typed record (name, ID type, last 4) is kept with the agreement.
  try {
    const { data: k } = await db.from("shop_kyc").select("selfie_path, id_path, shop_photo_path").eq("shop_id", shopId).maybeSingle();
    const paths = [k?.selfie_path, k?.id_path, k?.shop_photo_path].filter(Boolean);
    if (paths.length) { await db.storage.from(KYC_BUCKET).remove(paths); await db.from("shop_kyc").update({ selfie_path: null, id_path: null, shop_photo_path: null }).eq("shop_id", shopId); }
  } catch { /* table not there yet */ }

  const { data, error } = await db.rpc("admin_purge_shop", { p_shop: shopId, p_new_owner: admin.id });
  if (error) {
    const msg = /admin_purge_shop/.test(error.message || "") ? "Run database update 028 first." : /AutoPay/i.test(error.message || "") ? "Cancel this shop's AutoPay first." : "Could not delete. Nothing was changed.";
    return NextResponse.json({ error: msg }, { status: 500 });
  }
  // The shop's own Cashfree keys go too, and it can never take live payments again.
  await db.from("shop_gateways").delete().eq("shop_id", shopId);
  const when = new Date().toLocaleDateString("en-GB", { timeZone: "Asia/Kolkata", day: "2-digit", month: "short", year: "numeric" });
  await db.from("shops").update({ payment_mode: "test", admin_note: `Data deleted on ${when} · was "${shop.name.slice(0, 80)}"` }).eq("id", shopId);
  await logActivity(db, admin, { action: "Deleted shop data", type: "shop", id: shopId, name: shop.name,
    details: `${data?.orders || 0} orders, ${data?.items || 0} menu items, ${photos} photos removed. Payments to Paytoken and the signed agreement kept.` });
  return NextResponse.json({ ok: true, orders: data?.orders || 0, items: data?.items || 0, photos });
}
