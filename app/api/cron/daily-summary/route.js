import { NextResponse } from "next/server";
import { sendBackup } from "@/lib/backup";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { safeEqual } from "@/lib/secure";
import { summaryParts } from "@/lib/summary";
import { sendTemplate } from "@/lib/whatsapp";
import { hasFeature } from "@/lib/features";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const indiaToday = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());

// Runs every night (see vercel.json). Vercel calls it with "Authorization: Bearer CRON_SECRET".
export async function GET(req) {
  const secret = process.env.CRON_SECRET;
  const given = (req.headers.get("authorization") || "").replace(/^Bearer\s+/i, "");
  if (!secret || !safeEqual(given, secret)) return NextResponse.json({ error: "Not allowed" }, { status: 401 });
  // 🗄️ Nightly backup of all shop data, emailed to the team, whatever happens below.
  let backup = null;
  try { const b = await sendBackup(supabaseAdmin()); backup = { ok: b.ok, error: b.error, bytes: b.bytes }; } catch (e) { backup = { ok: false, error: String(e?.message || e) }; }

  const day = indiaToday();
  const db = supabaseAdmin();
  const { data: rows, error } = await db.rpc("daily_summaries", { p_day: day });
  if (error) return NextResponse.json({ error: "Could not build summaries" }, { status: 500 });

  const template = process.env.WHATSAPP_SUMMARY_TEMPLATE || "paytoken_daily_summary";
  const result = { day, sent: 0, skipped: 0, failed: 0 };
  // Only shops whose plan includes the daily WhatsApp summary (shops from before plans keep it).
  const { data: plan, error: planErr } = await db.from("shops").select("id, features");
  const allowed = planErr ? null : new Set((plan || []).filter((x) => hasFeature(x, "wa_summary")).map((x) => x.id));
  for (const r of rows || []) {
    if (allowed && !allowed.has(r.shop_id)) { result.skipped += 1; continue; }
    if (!Number(r.orders)) { result.skipped += 1; continue; } // no QR orders today: don't send (saves money)
    const values = summaryParts({
      shopName: r.shop_name, day, orders: r.orders, revenue: r.revenue, cups: r.cups,
      topItem: r.top_item, busyHour: r.busy_hour, yesterdayRevenue: r.yesterday_revenue,
    });
    const out = await sendTemplate(r.phone, template, values);
    if (out.sent) {
      result.sent += 1;
      await db.from("shops").update({ summary_last_sent: day }).eq("id", r.shop_id);
    } else {
      result.failed += 1;
      console.error("daily summary failed", r.shop_id, out.status, out.error);
    }
  }
  return NextResponse.json({ ...result, backup });
}
