import { NextResponse } from "next/server";
import { randomBytes } from "node:crypto";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { isUuid } from "@/lib/format";
import { imageType } from "@/lib/imageType";
import { shopUser } from "@/lib/accounts";

export const dynamic = "force-dynamic";
const MAX = 1024 * 1024; // the phone shrinks the photo before sending (about 150–400 KB)
const BUCKET = "menu-photos";
const fail = (error, status = 400) => NextResponse.json({ error }, { status });
const ownPath = (url) => { const m = String(url || "").match(new RegExp(`/storage/v1/object/public/${BUCKET}/(.+)$`)); return m ? m[1] : null; };

async function check(req, shopId) {
  if (!isUuid(shopId)) return { err: fail("Invalid request") };
  const db = supabaseAdmin();
  const me = await shopUser(req, db, shopId).catch(() => null);
  if (!me) return { err: fail("Please sign in again.", 401) };
  if (!["owner", "manager"].includes(me.role)) return { err: fail("Only the owner or manager can change the shop photo", 403) };
  const { data } = await db.from("shops").select("cover_url").eq("id", shopId).maybeSingle(); // empty before update 053
  return { db, shop: { ...me.shop, cover_url: data?.cover_url || null } };
}

// POST: the shop photo itself (JPG, PNG or WebP, up to 1 MB). Shown at the top of the customer menu.
export async function POST(req, { params }) {
  const { shopId } = await params;
  const c = await check(req, shopId);
  if (c.err) return c.err;
  if (Number(req.headers.get("content-length") || 0) > MAX) return fail("Photo is too big (max 1 MB)", 413);
  const buf = Buffer.from(await req.arrayBuffer());
  if (!buf.length || buf.length > MAX) return fail("Photo is too big (max 1 MB)", 413);
  const type = imageType(buf);
  if (!type) return fail("Please choose a JPG, PNG or WebP photo");
  const path = `${shopId}/cover-${randomBytes(6).toString("hex")}.${type[1]}`;
  const bucket = c.db.storage.from(BUCKET);
  const { error: upErr } = await bucket.upload(path, buf, { contentType: type[0], upsert: false, cacheControl: "31536000" });
  if (upErr) return fail("Could not save the photo. Please try again.", 500);
  const url = bucket.getPublicUrl(path).data.publicUrl;
  const { error } = await c.db.from("shops").update({ cover_url: url }).eq("id", shopId);
  if (error) {
    await bucket.remove([path]);
    return fail(/cover_url.*(does not exist|schema cache)|column.*cover_url/i.test(error.message || "") ? "Shop photo needs database update 053. Ask Paytoken to run it." : "Could not save the photo. Please try again.", 500);
  }
  const old = ownPath(c.shop.cover_url);
  if (old) await bucket.remove([old]);
  return NextResponse.json({ ok: true, url });
}

// DELETE: remove the shop photo.
export async function DELETE(req, { params }) {
  const { shopId } = await params;
  const c = await check(req, shopId);
  if (c.err) return c.err;
  await c.db.from("shops").update({ cover_url: null }).eq("id", shopId);
  const old = ownPath(c.shop.cover_url);
  if (old) await c.db.storage.from(BUCKET).remove([old]);
  return NextResponse.json({ ok: true });
}
