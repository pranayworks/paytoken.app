import { NextResponse } from "next/server";
import { selectCompat } from "@/lib/dbCompat";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { isPlatformAdmin } from "@/lib/admin";
import { indiaToday } from "@/lib/dates";
import { renewalMessage } from "@/lib/renewal";
import { revenueSummary } from "@/lib/revenue";
import { DEMO_SHOP_ID } from "@/lib/site";
import { DEMO_DASH_SHOP_ID } from "@/lib/demo";
import { logActivity } from "@/lib/activity";

export const dynamic = "force-dynamic";

// Team revenue dashboard: revenue and profit vs target, new paying shops, shops at risk, who owes.
export async function GET(req) {
  if (!(await isPlatformAdmin(req))) return NextResponse.json({ error: "Not allowed" }, { status: 403 });
  const db = supabaseAdmin();
  const today = indiaToday();
  const safe = async (q) => { try { const { data } = await q; return data || []; } catch { return []; } };
  const since = new Date(Date.UTC(+today.slice(0, 4), +today.slice(5, 7) - 7, 1)).toISOString().slice(0, 10);
  const [shops, recent, firsts, usage, settings] = await Promise.all([
    safe(selectCompat((c) => db.from("shops").select(c).limit(5000),
      "id, name, area, owner_phone, plan_name, plan_amount, billing_cycle, paid_until, suspended, created_at, autopay_status",
      ["billing_cycle", "autopay_status"])),
    safe(db.from("client_payments").select("shop_id, amount, paid_on").gte("paid_on", since).limit(20000)),
    // Each shop's first payment ever (to spot new paying shops), without loading every payment.
    safe(db.from("client_payments").select("shop_id, paid_on").order("paid_on", { ascending: true }).limit(20000)),
    safe(db.rpc("client_usage")),
    safe(db.from("admin_settings").select("key, value")),
  ]);
  const firstOf = {};
  for (const p of firsts) if (!firstOf[p.shop_id]) firstOf[p.shop_id] = p.paid_on;
  // Old payments only count for "first payment"; give them amount 0 outside the charted months.
  const payments = [...recent, ...Object.entries(firstOf).filter(([, d]) => d < since).map(([shop_id, paid_on]) => ({ shop_id, paid_on, amount: 0 }))];
  const set = Object.fromEntries(settings.map((s) => [s.key, s.value]));
  const sum = revenueSummary({ shops, payments, usage, settings: set, today, skip: [DEMO_SHOP_ID, DEMO_DASH_SHOP_ID] });
  const contact = process.env.NEXT_PUBLIC_SUPPORT_PHONE || "";
  const byId = Object.fromEntries(shops.map((s) => [s.id, s]));
  sum.dues = sum.dues.map((d) => ({ ...d, message: renewalMessage(byId[d.id], contact) }));
  return NextResponse.json(sum);
}

// Change the monthly costs or the profit target (₹, whole numbers).
export async function PATCH(req) {
  const actor = await isPlatformAdmin(req);
  if (!actor) return NextResponse.json({ error: "Not allowed" }, { status: 403 });
  let b = {};
  try { b = await req.json(); } catch {}
  const v = Number(b.value);
  if (!["monthly_costs", "profit_target"].includes(b.key) || !Number.isInteger(v) || v < 0 || v > 100000000) {
    return NextResponse.json({ error: "Enter a whole rupee amount." }, { status: 400 });
  }
  const db = supabaseAdmin();
  const { error } = await db.from("admin_settings").upsert({ key: b.key, value: String(v), updated_at: new Date().toISOString() });
  if (error) return NextResponse.json({ error: "Could not save. Please try again." }, { status: 500 });
  await logActivity(db, actor, { action: "Changed target", type: "setting", name: b.key === "monthly_costs" ? "Monthly costs" : "Profit target", details: `₹${v}` }).catch(() => {});
  return NextResponse.json({ ok: true });
}
