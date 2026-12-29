import { NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { isPlatformAdmin } from "@/lib/admin";
import { isUuid } from "@/lib/format";
import { cleanText } from "@/lib/secure";
import { logActivity } from "@/lib/activity";
import { KYC_BUCKET } from "@/lib/kyc";

export const dynamic = "force-dynamic";
const fail = (error, status = 400) => NextResponse.json({ error }, { status });

// GET ?shopId=…: the owner's verification with photo links that work for 5 minutes only (team only).
export async function GET(req) {
  const admin = await isPlatformAdmin(req);
  if (!admin) return fail("Not allowed", 403);
  const shopId = new URL(req.url).searchParams.get("shopId");
  if (!isUuid(shopId)) return fail("Invalid request");
  const db = supabaseAdmin();
  const { data, error } = await db.from("shop_kyc").select("*").eq("shop_id", shopId).maybeSingle();
  if (error) return fail(/shop_kyc|does not exist|schema cache/i.test(error.message || "") ? "Run database update 066 first." : "Could not load", 500);
  if (!data) return NextResponse.json({ kyc: null });
  const bucket = db.storage.from(KYC_BUCKET);
  const link = async (p) => (p ? (await bucket.createSignedUrl(p, 300).catch(() => ({ data: null }))).data?.signedUrl || null : null);
  const [selfie, id, shop] = await Promise.all([link(data.selfie_path), link(data.id_path), link(data.shop_photo_path)]);
  const { selfie_path: _a, id_path: _b, shop_photo_path: _c, ...rest } = data;
  await logActivity(db, admin, { action: "Viewed owner verification", type: "client", id: shopId, name: data.owner_name });
  return NextResponse.json({ kyc: { ...rest, photos: { selfie, id, shop } } });
}

// POST { shopId, action: approve | reject (reason) }
export async function POST(req) {
  const admin = await isPlatformAdmin(req);
  if (!admin) return fail("Not allowed", 403);
  const b = await req.json().catch(() => null);
  if (!b || !isUuid(b.shopId) || !["approve", "reject"].includes(b.action)) return fail("Invalid request");
  const db = supabaseAdmin();
  const { data: row } = await db.from("shop_kyc").select("status, owner_name").eq("shop_id", b.shopId).maybeSingle();
  if (!row) return fail("This owner hasn't sent their details yet.", 404);
  const reason = cleanText(b.reason, 300);
  if (b.action === "reject" && reason.length < 3) return fail("Type why, so the owner knows what to fix.");
  const upd = { status: b.action === "approve" ? "approved" : "rejected", reject_reason: b.action === "reject" ? reason : "", decided_at: new Date().toISOString(), decided_by: String(admin.email || admin.id).slice(0, 200) };
  const { error } = await db.from("shop_kyc").update(upd).eq("shop_id", b.shopId);
  if (error) return fail("Could not save. Please try again.", 500);
  await logActivity(db, admin, { action: b.action === "approve" ? "Approved owner verification" : "Rejected owner verification", type: "client", id: b.shopId, name: row.owner_name, details: reason });
  return NextResponse.json({ ok: true, status: upd.status });
}
