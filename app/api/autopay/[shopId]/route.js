import { NextResponse } from "next/server";
import { limit } from "@/lib/rateLimit";
import { timingSafeEqual } from "node:crypto";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { isUuid } from "@/lib/format";
import { getSubscription } from "@/lib/cashfree";
import { autopayLabel } from "@/lib/autopay";

export const dynamic = "force-dynamic";
const fail = (message, status = 400) => NextResponse.json({ error: message }, { status });
const sameKey = (a, b) => typeof a === "string" && typeof b === "string" && a.length === b.length && a.length >= 20 && timingSafeEqual(Buffer.from(a), Buffer.from(b));

async function load(shopId, key) {
  if (!isUuid(shopId)) return null;
  const { data: shop } = await supabaseAdmin().from("shops")
    .select("id, name, plan_name, billing_cycle, autopay_subscription_id, autopay_session_id, autopay_key, autopay_status, autopay_amount, autopay_next_date")
    .eq("id", shopId).maybeSingle();
  return shop && sameKey(String(key || ""), shop.autopay_key) ? shop : null;
}
const view = (s) => ({
  shopName: s.name, planName: s.plan_name || "Paytoken plan", cycle: s.billing_cycle === "yearly" ? "yearly" : "monthly",
  amount: s.autopay_amount, firstCharge: s.autopay_next_date, status: s.autopay_status, label: autopayLabel(s.autopay_status),
  // The checkout session is only handed out while the owner still has to approve.
  sessionId: ["LINK_SENT", "INITIALIZED"].includes(s.autopay_status) ? s.autopay_session_id : "",
  env: process.env.CASHFREE_ENV === "production" ? "production" : "sandbox",
});

// The shop owner's AutoPay link page reads this (link = /autopay/<shopId>?k=<secret key>).
export async function GET(req, { params }) {
  const { shopId } = await params;
  const shop = await load(shopId, new URL(req.url).searchParams.get("k"));
  if (!shop) return fail("This AutoPay link isn't valid any more. Ask Paytoken for a new one.", 404);
  return NextResponse.json(view(shop), { headers: { "Cache-Control": "no-store" } });
}

// After the owner comes back from Cashfree: ask Cashfree for the real status (never trust the browser).
export async function POST(req, { params }) {
  const limited = await limit(supabaseAdmin(), req, "autopay", { max: 10, windowSec: 600 });
  if (limited) return limited;
  const { shopId } = await params;
  const b = await req.json().catch(() => ({}));
  const shop = await load(shopId, b?.k);
  if (!shop) return fail("This AutoPay link isn't valid any more.", 404);
  try {
    const s = await getSubscription(shop.autopay_subscription_id);
    if (s.status && s.status !== shop.autopay_status) {
      const patch = { autopay_status: s.status, autopay_updated_at: new Date().toISOString(), ...(s.next ? { autopay_next_date: String(s.next).slice(0, 10) } : {}) };
      await supabaseAdmin().from("shops").update(patch).eq("id", shop.id);
      Object.assign(shop, patch);
    }
  } catch { /* show what we have */ }
  return NextResponse.json(view(shop));
}
