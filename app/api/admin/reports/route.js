import { NextResponse } from "next/server";
import { isPlatformAdmin } from "@/lib/admin";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { sendBackup } from "@/lib/backup";
import { sendMorning } from "@/lib/morning";
import { paymentWatch } from "@/lib/watch";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

// Team: run a background job now. POST { run: "backup" | "morning" | "payments" }
export async function POST(req) {
  if (!(await isPlatformAdmin(req))) return NextResponse.json({ error: "Only the Paytoken team" }, { status: 403 });
  const { run } = await req.json().catch(() => ({}));
  const db = supabaseAdmin();
  try {
    if (run === "backup") { const r = await sendBackup(db); return NextResponse.json({ ok: r.ok, why: r.ok ? `Backup emailed to ${r.to} ✓ (${Math.max(1, Math.round(r.bytes / 1024))} KB)` : r.error }); }
    if (run === "morning") { const r = await sendMorning(db); return NextResponse.json({ ok: r.ok, why: r.ok ? `Morning report emailed ✓ (${r.orders} orders yesterday)` : r.error }); }
    if (run === "payments") { const r = await paymentWatch(db); return NextResponse.json({ ok: true, why: `Checked ${r.checked} waiting payment(s): ${r.fixed.length} confirmed late, ${r.wrong.length} wrong amount.` }); }
  } catch (e) { return NextResponse.json({ ok: false, why: String(e?.message || e).slice(0, 200) }, { status: 500 }); }
  return NextResponse.json({ error: "Unknown job" }, { status: 400 });
}
