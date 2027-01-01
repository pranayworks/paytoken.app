import { NextResponse } from "next/server";
import { randomBytes } from "node:crypto";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { isUuid, indiaToday } from "@/lib/format";
import { imageType } from "@/lib/imageType";
import { isTeamOwner } from "@/lib/shopGateway";
import { logActivity } from "@/lib/activity";
import { KYC_BUCKET, KYC_MAX, KYC_PHOTOS, kycState, checkKycFields } from "@/lib/kyc";
import { teamPush } from "@/lib/teamPush";

export const dynamic = "force-dynamic";
const fail = (error, status = 400) => NextResponse.json({ error }, { status });
const tableMissing = (e) => /shop_kyc|relation .* does not exist|schema cache/i.test(String(e?.message || ""));

// Only the signed-in OWNER of this shop, or a co-owner (partner). Not staff.
// { err: 401 } when the sign-in has expired (the page then refreshes it and tries again), { err: 403 } otherwise.
async function ownerOf(req, shopId) {
  const token = (req.headers.get("authorization") || "").replace(/^Bearer\s+/i, "");
  if (!isUuid(shopId)) return { err: 403 };
  if (!token || token.length > 4096) return { err: 401 };
  const db = supabaseAdmin();
  const { data, error } = await db.auth.getUser(token);
  if (error || !data?.user?.id) return { err: 401 };
  const { data: shop } = await db.from("shops").select("id, name, owner_id, owner_name, owner_phone, created_at, is_demo").eq("id", shopId).maybeSingle();
  if (!shop) return { err: 403 };
  if (shop.owner_id !== data.user.id) {
    const { data: m } = await db.from("shop_members").select("role").eq("shop_id", shopId).eq("user_id", data.user.id).maybeSingle();
    if (m?.role !== "partner") return { err: 403 };
  }
  return { db, user: data.user, shop };
}
const refused = (me) => me.err === 401 ? fail("Your login has expired. Please sign in again.", 401) : fail("Only the shop owner can send these details.", 403);

// Does this owner still need to verify? Never shows photos back.
export async function GET(req, { params }) {
  const { shopId } = await params;
  const me = await ownerOf(req, shopId);
  if (me.err) return refused(me);
  if (me.shop.is_demo || isTeamOwner(me.shop.owner_id)) return NextResponse.json({ needed: false, locked: false, status: "skip" });
  const { data, error } = await me.db.from("shop_kyc").select("status, reject_reason, submitted_at, owner_name").eq("shop_id", shopId).maybeSingle();
  // Database update not run yet: never lock the owner out.
  if (error) return NextResponse.json({ needed: false, locked: false, status: "none", setup: tableMissing(error) ? "missing" : "error" });
  return NextResponse.json({
    ...kycState(data, me.shop.created_at, indiaToday()),
    reason: data?.status === "rejected" ? data.reject_reason : "",
    submitted_at: data?.submitted_at || null,
    prefill: { owner_name: me.shop.owner_name || "", owner_phone: me.shop.owner_phone || "" },
  });
}

// The form: details + 3 photos (multipart). Allowed when there is nothing yet, or after the team rejected it.
export async function POST(req, { params }) {
  const { shopId } = await params;
  const me = await ownerOf(req, shopId);
  if (me.err) return refused(me);
  if (Number(req.headers.get("content-length") || 0) > 4 * KYC_MAX) return fail("Photos are too big. Please try again.", 413);
  const form = await req.formData().catch(() => null);
  if (!form) return fail("Invalid request");
  const fields = Object.fromEntries(["owner_name", "owner_phone", "shop_address", "id_type", "id_last4", "business_proof", "confirm"].map((k) => [k, form.get(k)]));
  const chk = checkKycFields(fields);
  if (!chk.ok) return fail(chk.error);

  const { data: had, error: hadErr } = await me.db.from("shop_kyc").select("status, selfie_path, id_path, shop_photo_path").eq("shop_id", shopId).maybeSingle();
  if (hadErr) return fail(tableMissing(hadErr) ? "Verification can't be saved yet. Please tell Paytoken (database update 066)." : "Could not save. Please try again.", 500);
  if (had && had.status !== "rejected") return fail(had.status === "approved" ? "Your shop is already verified." : "Your details are already with Paytoken for checking.", 409);

  // Check every photo before saving any.
  const photos = {};
  for (const k of Object.keys(KYC_PHOTOS)) {
    const f = form.get(k);
    if (!f || typeof f.arrayBuffer !== "function") return fail(`Please add the ${KYC_PHOTOS[k].toLowerCase()}.`);
    const buf = Buffer.from(await f.arrayBuffer());
    if (!buf.length || buf.length > KYC_MAX) return fail(`The ${KYC_PHOTOS[k].toLowerCase()} is too big (max 1 MB).`, 413);
    const type = imageType(buf);
    if (!type) return fail(`The ${KYC_PHOTOS[k].toLowerCase()} must be a JPG, PNG or WebP photo.`);
    photos[k] = { buf, type };
  }
  const bucket = me.db.storage.from(KYC_BUCKET);
  const saved = {};
  for (const [k, p] of Object.entries(photos)) {
    const path = `${shopId}/${k}-${randomBytes(8).toString("hex")}.${p.type[1]}`;
    const { error } = await bucket.upload(path, p.buf, { contentType: p.type[0], upsert: false });
    if (error) { if (Object.keys(saved).length) await bucket.remove(Object.values(saved)); return fail("Could not save the photos. Please try again.", 500); }
    saved[k] = path;
  }
  const row = {
    shop_id: shopId, user_id: me.user.id, ...chk.row,
    selfie_path: saved.selfie, id_path: saved.id, shop_photo_path: saved.shop,
    status: "pending", reject_reason: "", submitted_at: new Date().toISOString(), decided_at: null, decided_by: "",
    ip: String(req.headers.get("x-forwarded-for") || "").split(",")[0].trim().slice(0, 64),
    user_agent: String(req.headers.get("user-agent") || "").slice(0, 300),
  };
  const { error } = had ? await me.db.from("shop_kyc").update(row).eq("shop_id", shopId) : await me.db.from("shop_kyc").insert(row);
  if (error) { await bucket.remove(Object.values(saved)); return fail("Could not save. Please try again.", 500); }
  if (had) { const old = [had.selfie_path, had.id_path, had.shop_photo_path].filter(Boolean); if (old.length) await bucket.remove(old); }
  await logActivity(me.db, { id: me.user.id, email: me.user.email }, { action: had ? "Sent verification again" : "Sent owner verification", type: "client", id: shopId, name: me.shop.name, details: `${chk.row.owner_name} · ${chk.row.id_type} ending ${chk.row.id_last4}` });
  await teamPush(me.db, { title: "🪪 Owner verification to check", body: `${me.shop.name} · ${chk.row.owner_name}`, url: "/admin/clients?filter=kyc", tag: `kyc-${shopId}` });
  return NextResponse.json({ ok: true, status: "pending" });
}
