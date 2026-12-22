import { NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabaseAdmin";

export const dynamic = "force-dynamic";

// For the site-down alert: 200 when the website AND the database answer, 503 when either is broken.
export async function GET() {
  const started = Date.now();
  try {
    const { error } = await Promise.race([
      supabaseAdmin().from("plans").select("key", { count: "exact", head: true }),
      new Promise((_, no) => setTimeout(() => no(new Error("database timeout")), 8000)),
    ]);
    if (error) throw new Error(error.message);
    return NextResponse.json({ ok: true, db: "ok", ms: Date.now() - started }, { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    return NextResponse.json({ ok: false, db: "down", error: String(e.message || e).slice(0, 120) }, { status: 503, headers: { "Cache-Control": "no-store" } });
  }
}
