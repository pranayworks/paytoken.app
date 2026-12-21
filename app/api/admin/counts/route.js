import { NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { isPlatformAdmin } from "@/lib/admin";

export const dynamic = "force-dynamic";

// Small numbers for the team console menu: open Help requests and new demo requests.
export async function GET(req) {
  if (!(await isPlatformAdmin(req))) return NextResponse.json({ error: "Only the Paytoken team" }, { status: 403 });
  const db = supabaseAdmin();
  const [help, leads] = await Promise.all([
    db.from("help_requests").select("id", { count: "exact", head: true }).eq("status", "open"),
    db.from("leads").select("id", { count: "exact", head: true }).eq("status", "new"),
  ]);
  return NextResponse.json({ help: help.error ? 0 : help.count || 0, leads: leads.error ? 0 : leads.count || 0 });
}
