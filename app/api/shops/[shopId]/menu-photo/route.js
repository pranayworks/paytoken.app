import { NextResponse } from "next/server";
import { limit } from "@/lib/rateLimit";
import { randomBytes } from "node:crypto";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { isUuid } from "@/lib/format";
import { imageType } from "@/lib/imageType";
import { shopUser } from "@/lib/accounts";

export const dynamic = "force-dynamic";
const MAX = 1024 * 1024; // the phone shrinks photos to about 100–300 KB before sending
const BUCKET = "menu-photos";
const fail = (error, status = 400) => NextResponse.json({ error }, { status });

async function check(req, shopId, itemId) {
  if (!isUuid(shopId) || !isUuid(itemId)) return { err: fail("Invalid request") };
  const db = supabaseAdmin();
  const me = await shopUser(req, db, shopId);
  if (!me || !["owner", "manager"].includes(me.role)) return { err: fail("Only the owner or manager can change menu photos", 403) };
  const { data: item, error } = await db.from("menu_items").select("id, photo_url").eq("id", itemId).eq("shop_id", shopId).maybeSingle();
  if (error && /photo_url/.test(error.message || "")) return { err: fail("Menu photos need the latest database update (023). Ask Paytoken to run it.", 503) };
  if (!item) return { err: fail("Item not found", 404) };
  return { db, item };
}

// The file name inside our bucket, for a photo we stored (so the old one can be deleted).
const ownPath = (url) => { const m = String(url || "").match(new RegExp(`/storage/v1/object/public/${BUCKET}/(.+)$`)); return m ? m[1] : null; };

const thumbPath = (path) => path.replace(/\.[a-z0-9]+$/i, "-t.jpg");
const THUMB_MAX = 100 * 1024;

// Add or change an item's photo. Body: the image file itself (JPG, PNG or WebP, up to 1 MB).
// ?thumb=1: the small copy for the menu list (JPEG, up to 100 KB), sent right after the photo.
export async function POST(req, { params }) {
  const limited = await limit(supabaseAdmin(), req, "menuphoto", { max: 120, windowSec: 3600 });
  if (limited) return limited;
  const { shopId } = await params;
  const q = new URL(req.url).searchParams;
  const itemId = q.get("item") || "";
  const c = await check(req, shopId, itemId);
  if (c.err) return c.err;
  const isThumb = q.get("thumb") === "1";
  const sizeLimit = isThumb ? THUMB_MAX : MAX;
  const len = Number(req.headers.get("content-length") || 0);
  if (len > sizeLimit) return fail("Photo is too big (max 1 MB)", 413);
  const buf = Buffer.from(await req.arrayBuffer());
  if (!buf.length || buf.length > sizeLimit) return fail("Photo is too big (max 1 MB)", 413);
  const type = imageType(buf);
  if (!type) return fail("Please choose a JPG, PNG or WebP photo");
  if (isThumb) {
    const main = ownPath(c.item.photo_url);
    if (!main || type[1] !== "jpg") return fail("Add the photo first");
    const { error } = await c.db.storage.from(BUCKET).upload(thumbPath(main), buf, { contentType: "image/jpeg", upsert: true, cacheControl: "31536000" });
    if (error) return fail("Could not save the photo. Please try again.", 500);
    return NextResponse.json({ ok: true });
  }
  const path = `${shopId}/${itemId}-${randomBytes(6).toString("hex")}.${type[1]}`;
  const bucket = c.db.storage.from(BUCKET);
  const { error: upErr } = await bucket.upload(path, buf, { contentType: type[0], upsert: false, cacheControl: "31536000" });
  if (upErr) return fail("Could not save the photo. Please try again.", 500);
  const url = bucket.getPublicUrl(path).data.publicUrl;
  const { error } = await c.db.from("menu_items").update({ photo_url: url }).eq("id", itemId);
  if (error) return fail("Could not save the photo. Please try again.", 500);
  const old = ownPath(c.item.photo_url);
  if (old) await bucket.remove([old, thumbPath(old)]);
  return NextResponse.json({ ok: true, url });
}

// Remove an item's photo.
export async function DELETE(req, { params }) {
  const limited = await limit(supabaseAdmin(), req, "menuphoto", { max: 120, windowSec: 3600 });
  if (limited) return limited;
  const { shopId } = await params;
  const itemId = new URL(req.url).searchParams.get("item") || "";
  const c = await check(req, shopId, itemId);
  if (c.err) return c.err;
  await c.db.from("menu_items").update({ photo_url: null }).eq("id", itemId);
  const old = ownPath(c.item.photo_url);
  if (old) await c.db.storage.from(BUCKET).remove([old, thumbPath(old)]);
  return NextResponse.json({ ok: true });
}
