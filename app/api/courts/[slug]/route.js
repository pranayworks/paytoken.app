import { NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabaseAdmin";

export const dynamic = "force-dynamic";

// Public: a food court and the shops in it (the court page then loads each shop's own menu).
export async function GET(_req, { params }) {
  const { slug } = await params;
  if (typeof slug !== "string" || !/^[a-z0-9][a-z0-9-]{1,38}[a-z0-9]$/.test(slug)) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const db = supabaseAdmin();
  const { data: court } = await db.from("food_courts").select("id, slug, name, area, active").eq("slug", slug).maybeSingle();
  if (!court || !court.active) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const { data: shops } = await db.from("shops").select("id, name, area").eq("court_id", court.id).eq("suspended", false).order("name").limit(60);
  return NextResponse.json({ court: { slug: court.slug, name: court.name, area: court.area || "" }, shops: (shops || []).map((s) => ({ id: s.id, name: s.name, area: s.area || "" })) },
    { headers: { "Cache-Control": "public, max-age=30, s-maxage=30" } });
}
