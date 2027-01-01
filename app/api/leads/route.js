import { NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { clientHash, cleanText } from "@/lib/secure";
import { isPlatformAdmin } from "@/lib/admin";
import { logActivity } from "@/lib/activity";
import { sendLeadEmail } from "@/lib/leadEmail";
import { getPlans } from "@/lib/plansData";
import { selectCompat, writeCompat } from "@/lib/dbCompat";
import { teamPush } from "@/lib/teamPush";

export const dynamic = "force-dynamic";

const SHOP_TYPES = ["Tea / coffee stall", "Tiffin centre", "Juice / beverages", "Fast food", "Bakery / sweets", "Restaurant", "Other"];
const STATUSES = ["new", "contacted", "demo_done", "won", "lost"];
const fail = (message, status = 400) => NextResponse.json({ error: message }, { status });

// "2026-12-14T16:30" typed on an Indian phone means India time. Must be within the next 60 days.
function preferredTime(v) {
  if (typeof v !== "string" || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(v)) return null;
  const d = new Date(`${v}:00+05:30`);
  const now = Date.now();
  if (Number.isNaN(d.getTime()) || d.getTime() < now - 5 * 60 * 1000 || d.getTime() > now + 60 * 86400 * 1000) return null;
  return d.toISOString();
}

// "Book a free demo" form on the sales website.
export async function POST(req) {
  const body = await req.json().catch(() => null);
  if (!body) return fail("Invalid form");
  if (body.website) return NextResponse.json({ ok: true }); // honeypot field: bots fill it, people never see it

  const lead = {
    name: cleanText(body.name, 80),
    phone: typeof body.phone === "string" ? body.phone.replace(/\D/g, "").slice(-10) : "",
    shop_name: cleanText(body.shopName, 100),
    shop_type: SHOP_TYPES.includes(body.shopType) ? body.shopType : "Other",
    area: cleanText(body.area, 100),
    message: cleanText(body.message, 500),
    preferred_at: preferredTime(body.preferredAt),
    source: body.source === "referral" ? "referral" : "demo",
    referrer_name: "",
    referrer_phone: "",
  };
  if (lead.source === "referral") {
    lead.preferred_at = null;
    lead.referrer_name = cleanText(body.referrerName, 80);
    lead.referrer_phone = typeof body.referrerPhone === "string" ? body.referrerPhone.replace(/\D/g, "").slice(-10) : "";
    if (lead.referrer_name.length < 2) return fail("Please enter your name.");
    if (!/^[6-9]\d{9}$/.test(lead.referrer_phone)) return fail("Please enter your valid 10-digit mobile number.");
    if (lead.referrer_phone === lead.phone) return fail("Please enter the shop owner's number, not yours.");
  }
  if (lead.name.length < 2) return fail(lead.source === "referral" ? "Please enter the owner's name." : "Please enter your name.");
  if (!/^[6-9]\d{9}$/.test(lead.phone)) return fail("Please enter a valid 10-digit mobile number.");
  if (lead.shop_name.length < 2) return fail("Please enter your shop name.");

  const db = supabaseAdmin();
  const client = clientHash(req);
  const since = new Date(Date.now() - 60 * 60 * 1000).toISOString();
  const { count } = await db.from("leads").select("id", { count: "exact", head: true }).eq("client_hash", client).gte("created_at", since);
  if ((count || 0) >= 5) return fail("We already have your request. We'll call you soon!", 429);

  // The plan picked on the pricing page, if any (only real, active plans are kept).
  if (lead.source === "demo" && typeof body.plan === "string" && body.plan) {
    const { plans } = await getPlans({ includeHidden: false });
    const plan = plans.find((p) => p.key === body.plan);
    if (plan) {
      lead.plan_key = plan.key;
      lead.billing_cycle = body.cycle === "yearly" ? "yearly" : "monthly";
      lead.plan_label = `${plan.name} · ${lead.billing_cycle === "yearly" ? "Yearly" : "Monthly"}`;
    }
  }
  const row = { ...lead };
  delete row.plan_label; // only for the email
  const { data: saved, error } = await writeCompat((r) => db.from("leads").insert(r).select("id").single(), { ...row, client_hash: client }, ["plan_key", "billing_cycle"]);
  if (error) return fail("Could not send. Please try again or WhatsApp us.", 500);
  await sendLeadEmail({ ...lead, id: saved?.id }); // never throws; the lead is already saved
  await teamPush(db, { title: lead.source === "referral" ? "🤝 New referral" : "📩 New demo request", body: [lead.shop_name, lead.name, lead.area].filter(Boolean).join(" · "), url: "/admin/leads", tag: `lead-${saved?.id}` });
  return NextResponse.json({ ok: true });
}

// Leads list and status updates: only for platform admins (PLATFORM_ADMIN_EMAILS).
export async function GET(req) {
  if (!(await isPlatformAdmin(req))) return fail("Not allowed", 403);
  const { data, error } = await selectCompat((c) => supabaseAdmin().from("leads").select(c).order("created_at", { ascending: false }).limit(500),
    "id, name, phone, shop_name, shop_type, area, message, status, created_at, preferred_at, source, referrer_name, referrer_phone, plan_key, billing_cycle",
    ["plan_key", "billing_cycle"]);
  if (error) return fail("Could not load leads", 500);
  return NextResponse.json({ leads: data });
}

export async function PATCH(req) {
  const actor = await isPlatformAdmin(req);
  if (!actor) return fail("Not allowed", 403);
  const body = await req.json().catch(() => null);
  if (typeof body?.id !== "string" || !STATUSES.includes(body?.status)) return fail("Invalid update");
  const { data: lead, error } = await supabaseAdmin().from("leads").update({ status: body.status }).eq("id", body.id).select("shop_name").maybeSingle();
  if (error) return fail("Could not update", 500);
  await logActivity(supabaseAdmin(), actor, { action: "Updated demo request", type: "lead", id: body.id, name: lead?.shop_name || "", details: `status → ${body.status}` });
  return NextResponse.json({ ok: true });
}
