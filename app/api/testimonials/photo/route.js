import { NextResponse } from "next/server";
import { limit } from "@/lib/rateLimit";
import { revalidatePath } from "next/cache";
import { randomBytes } from "node:crypto";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { isPlatformAdmin } from "@/lib/admin";
import { imageType } from "@/lib/imageType";

export const dynamic = "force-dynamic";
const fail = (message, status = 400) => NextResponse.json({ error: message }, { status });
const MAX = 2 * 1024 * 1024;

// Owner photo for a testimonial. Paytoken team only. Body: the image file itself.
export async function POST(req) {
  const limited = await limit(supabaseAdmin(), req, "testiphoto", { max: 60, windowSec: 3600 });
  if (limited) return limited;
  if (!(await isPlatformAdmin(req))) return fail("Not allowed", 403);
  const id = new URL(req.url).searchParams.get("id") || "";
  if (!/^[0-9a-f-]{36}$/i.test(id)) return fail("Invalid testimonial");
  const len = Number(req.headers.get("content-length") || 0);
  if (len > MAX) return fail("Photo is too big (max 2 MB)", 413);
  const buf = Buffer.from(await req.arrayBuffer());
  if (!buf.length || buf.length > MAX) return fail("Photo is too big (max 2 MB)", 413);
  const type = imageType(buf);
  if (!type) return fail("Please upload a JPG, PNG or WebP photo");

  const db = supabaseAdmin();
  const { data: row } = await db.from("testimonials").select("id").eq("id", id).maybeSingle();
  if (!row) return fail("Testimonial not found", 404);

  const path = `testimonials/${id}-${randomBytes(6).toString("hex")}.${type[1]}`;
  const bucket = db.storage.from("site-media");
  const { error: upErr } = await bucket.upload(path, buf, { contentType: type[0], upsert: false, cacheControl: "31536000" });
  if (upErr) return fail("Could not save the photo", 500);
  const url = bucket.getPublicUrl(path).data.publicUrl;
  const { error } = await db.from("testimonials").update({ photo_url: url }).eq("id", id);
  if (error) return fail("Could not save the photo", 500);
  try { revalidatePath("/"); revalidatePath("/why-paytoken"); } catch { /* not available in tests */ }
  return NextResponse.json({ ok: true, url });
}
