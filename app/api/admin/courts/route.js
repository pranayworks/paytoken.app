import { NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { isPlatformAdmin } from "@/lib/admin";
import { logActivity } from "@/lib/activity";
import { cleanText } from "@/lib/secure";
import { isUuid } from "@/lib/format";
import { slugify, validSlug } from "@/lib/slug";

export const dynamic = "force-dynamic";
const fail = (error, status = 400) => NextResponse.json({ error }, { status });
const needs073 = (e) => /food_courts|court_id/.test(e?.message || "");

// GET — every food court with its shops, plus all shops (to pick from).
export async function GET(req) {
  if (!(await isPlatformAdmin(req))) return fail("Only the Paytoken team", 403);
  const db = supabaseAdmin();
  const [{ data: courts, error }, { data: shops, error: sErr }] = await Promise.all([
    db.from("food_courts").select("id, slug, name, area, active, created_at").order("created_at", { ascending: false }).limit(200),
    db.from("shops").select("id, name, area, court_id, payment_mode, suspended").order("name").limit(2000),
  ]);
  if (error || sErr) return fail(needs073(error || sErr) ? "Food courts need database update 073. Run it in Supabase first." : "Could not load", 503);
  return NextResponse.json({ courts: courts || [], shops: (shops || []).map((s) => ({ id: s.id, name: s.name, area: s.area || "", court_id: s.court_id, online: s.payment_mode === "cashfree" || s.payment_mode === "phonepe", suspended: !!s.suspended })) });
}

// POST { action: "create", name, area, slug? } | { action: "save", id, name, area, active } |
//      { action: "shops", id, shopIds: [] } (replaces the court's shops) | { action: "delete", id }
export async function POST(req) {
  const actor = await isPlatformAdmin(req);
  if (!actor) return fail("Only the Paytoken team", 403);
  const b = await req.json().catch(() => null);
  if (!b || typeof b.action !== "string") return fail("Invalid request");
  const db = supabaseAdmin();

  if (b.action === "create") {
    const name = cleanText(b.name, 80);
    if (name.length < 2) return fail("Give the food court a name.");
    const slug = b.slug ? String(b.slug).toLowerCase().trim() : slugify(name);
    if (!validSlug(slug)) return fail("Link name: 3 to 40 small letters, numbers and dashes.");
    const { data: taken } = await db.from("food_courts").select("id").eq("slug", slug).maybeSingle();
    if (taken) return fail("That link name is taken. Try another.", 409);
    const { data, error } = await db.from("food_courts").insert({ name, area: cleanText(b.area, 80), slug, active: true }).select("id, slug").single();
    if (error) return fail(needs073(error) ? "Food courts need database update 073. Run it in Supabase first." : /duplicate|unique/.test(error.message || "") ? "That link name is taken. Try another." : "Could not save", error.code === "23505" ? 409 : 500);
    await logActivity(db, actor, { action: "Created food court", type: "court", id: data.id, name });
    return NextResponse.json({ ok: true, id: data.id, slug: data.slug });
  }

  if (!isUuid(b.id)) return fail("Invalid request");
  const { data: court } = await db.from("food_courts").select("id, name").eq("id", b.id).maybeSingle();
  if (!court) return fail("Food court not found", 404);

  if (b.action === "save") {
    const name = cleanText(b.name, 80);
    if (name.length < 2) return fail("Give the food court a name.");
    const { error } = await db.from("food_courts").update({ name, area: cleanText(b.area, 80), active: b.active !== false }).eq("id", b.id);
    if (error) return fail("Could not save", 500);
    await logActivity(db, actor, { action: b.active === false ? "Turned off food court" : "Edited food court", type: "court", id: b.id, name });
    return NextResponse.json({ ok: true });
  }

  if (b.action === "shops") {
    const ids = Array.isArray(b.shopIds) ? [...new Set(b.shopIds.filter(isUuid))].slice(0, 60) : null;
    if (!ids) return fail("Invalid request");
    // A shop is in at most one court: taking it into this one moves it out of any other.
    const { error: e1 } = await db.from("shops").update({ court_id: null }).eq("court_id", b.id);
    if (e1) return fail("Could not save", 500);
    if (ids.length) {
      const { error: e2 } = await db.from("shops").update({ court_id: b.id }).in("id", ids);
      if (e2) return fail("Could not save", 500);
    }
    await logActivity(db, actor, { action: "Set food court shops", type: "court", id: b.id, name: court.name, details: `${ids.length} shops` });
    return NextResponse.json({ ok: true, count: ids.length });
  }

  if (b.action === "delete") {
    await db.from("shops").update({ court_id: null }).eq("court_id", b.id);
    const { error } = await db.from("food_courts").delete().eq("id", b.id);
    if (error) return fail("Could not delete", 500);
    await logActivity(db, actor, { action: "Deleted food court", type: "court", id: b.id, name: court.name });
    return NextResponse.json({ ok: true });
  }
  return fail("Invalid request");
}
