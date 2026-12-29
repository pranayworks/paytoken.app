import { NextResponse } from "next/server";
import { indiaToday } from "@/lib/dates";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { isUuid } from "@/lib/format";
import { shopUser } from "@/lib/accounts";
import { createCashfreeOrder, cashfreeConfigured, cashfreeEnv } from "@/lib/cashfree";
import { confirmPlanOrder, planChoices } from "@/lib/planPay";
import { isDeletedShop } from "@/lib/deletedShop";

export const dynamic = "force-dynamic";
const fail = (error, status = 400, code = "") => NextResponse.json({ error, ...(code ? { code } : {}) }, { status });
const isMobile = (p) => typeof p === "string" && /^[6-9]\d{9}$/.test(p);
const COLS = "id, name, owner_id, plan_name, plan_key, plan_amount, billing_cycle, owner_phone, paid_until, suspended, admin_note";

// "Pay now": the shop owner pays their Paytoken plan by UPI. The money goes to Paytoken's own Cashfree account;
// once Cashfree confirms it, the plan is extended and the shop switches back on by itself.
export async function POST(req, { params }) {
  const { shopId } = await params;
  if (!isUuid(shopId)) return fail("Invalid request");
  const db = supabaseAdmin();
  const me = await shopUser(req, db, shopId, COLS);
  if (!me || me.role !== "owner") return fail("Only the shop owner can pay the plan", 403);
  const shop = me.shop;
  if (isDeletedShop(shop)) return fail("This shop was closed.", 409);
  const b = await req.json().catch(() => ({}));
  // AutoPay already pays the plan: no second payment by hand unless the plan has ended or the shop is paused.
  const { data: ap, error: apErr } = await db.from("shops").select("autopay_status").eq("id", shopId).maybeSingle();
  const ended = !shop.paid_until || shop.paid_until < indiaToday() || shop.suspended;
  if (!apErr && ap?.autopay_status === "ACTIVE" && !ended) return fail("AutoPay is on, so your plan renews by itself. No need to pay by hand.", 409, "autopay");
  // Monthly or yearly: the owner picks; the price always comes from the server, never from the browser.
  const choices = await planChoices(db, shop);
  const want = b?.cycle === "yearly" || b?.cycle === "monthly" ? b.cycle : choices.cycle;
  const amount = choices[want];
  if (!Number.isInteger(amount) || amount <= 0) {
    if (want !== choices.cycle) return fail("Yearly payment isn't available for your plan. Please contact Paytoken.", 400, "noCycle");
    return fail("Your plan price isn't set yet. Please contact Paytoken.", 400, "noPlan");
  }
  if (!cashfreeConfigured()) return fail("Online payment isn't available right now. Please contact Paytoken.", 503, "notSetUp");
  const phone = isMobile(b?.phone) ? b.phone : isMobile(shop.owner_phone) ? shop.owner_phone : null;
  if (!phone) return fail("Please enter your 10-digit mobile number.", 400, "phone");

  // At most 5 payments started in 30 minutes (stops someone filling the list).
  const since = new Date(Date.now() - 30 * 60000).toISOString();
  const { count, error: cErr } = await db.from("plan_orders").select("id", { count: "exact", head: true }).eq("shop_id", shopId).gte("created_at", since);
  if (cErr) return fail("Please ask Paytoken to run the latest database update (031).", 503);
  if ((count || 0) >= 5) return fail("Too many tries. Please wait a few minutes.", 429, "tooMany");

  const months = want === "yearly" ? 12 : 1;
  const { data: po, error } = await db.from("plan_orders").insert({ shop_id: shopId, amount, months, status: "awaiting", created_by: me.user.id }).select("id, amount").single();
  if (error || !po) return fail("Could not start the payment.", 500);
  const site = (process.env.NEXT_PUBLIC_SITE_URL || "").replace(/\/+$/, "");
  try {
    const cf = await createCashfreeOrder({
      orderId: po.id, amountRupees: amount, phone, creds: null, split: null, // Paytoken's own account: this is Paytoken's fee
      returnUrl: `${site}/dashboard/${shopId}?planpay=${po.id}`, notifyUrl: `${site}/api/cashfree/webhook`,
    });
    return NextResponse.json({ paymentId: po.id, amount, paymentSessionId: cf.paymentSessionId, cashfreeEnv: cashfreeEnv() });
  } catch {
    await db.from("plan_orders").update({ status: "failed" }).eq("id", po.id);
    return fail("Payment could not start. Please try again.", 502);
  }
}

// After paying: asks Cashfree whether the money arrived. { status: "paid", paidUntil } once it has.
export async function GET(req, { params }) {
  const { shopId } = await params;
  const url = new URL(req.url);
  // ?choices=1 → what the owner can pay: { cycle, monthly, yearly, saving }.
  if (url.searchParams.get("choices")) {
    if (!isUuid(shopId)) return fail("Invalid request");
    const db = supabaseAdmin();
    const me = await shopUser(req, db, shopId, COLS);
    if (!me || me.role !== "owner") return fail("Not allowed", 403);
    return NextResponse.json(await planChoices(db, me.shop));
  }
  const id = url.searchParams.get("po") || "";
  if (!isUuid(shopId) || !isUuid(id)) return fail("Invalid request");
  const db = supabaseAdmin();
  const me = await shopUser(req, db, shopId, "id, name, owner_id");
  if (!me || !["owner", "manager"].includes(me.role)) return fail("Not allowed", 403);
  const { data: po } = await db.from("plan_orders").select("id, shop_id, amount, months, status").eq("id", id).eq("shop_id", shopId).maybeSingle();
  if (!po) return fail("Payment not found", 404);
  try { await confirmPlanOrder(db, po); } catch { /* Cashfree unreachable or amount wrong: keep waiting; the webhook may still confirm */ }
  const { data: now } = await db.from("plan_orders").select("status").eq("id", id).maybeSingle();
  const { data: shop } = await db.from("shops").select("paid_until, suspended").eq("id", shopId).maybeSingle();
  return NextResponse.json({ status: now?.status || po.status, paidUntil: shop?.paid_until || null, suspended: !!shop?.suspended });
}
