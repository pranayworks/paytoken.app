import "server-only";
import { addMonths, indiaToday } from "@/lib/dates";
import { logActivity } from "@/lib/activity";
import { niceDate } from "@/lib/renewal";
import { cashfreeStatusFor } from "@/lib/shopGateway";
import { teamEmail, sendTeamEmail } from "@/lib/teamEmail";
import { scriptConfigured, notePayment } from "@/lib/googleScript";

// Paytoken's own fee. A shop's plan is "unpaid" GRACE_DAYS after its end date; then it is paused automatically.
export const graceDays = () => {
  const n = Number(process.env.PAUSE_AFTER_DAYS ?? 3);
  return Number.isInteger(n) && n >= 0 && n <= 60 ? n : 3;
};

// Records a plan payment like the team's "Record payment" button: a payment row (invoice number from the
// database), the plan extended by one cycle, and the shop switched back on. The same Cashfree payment twice = once.
export async function recordPlanCharge(db, shop, { amount, months, ref, method, note }) {
  const cleanRef = String(ref || "").slice(0, 120);
  if (cleanRef) {
    const { data: seen } = await db.from("client_payments").select("id").eq("ref", cleanRef).limit(1);
    if (seen?.length) return { duplicate: true };
  }
  const today = indiaToday();
  const from = shop.paid_until && shop.paid_until > today ? shop.paid_until : today;
  const to = addMonths(from, months);
  const { error } = await db.from("client_payments").insert({
    shop_id: shop.id, amount, paid_on: today, method, note, period_from: from, period_to: to, kind: "plan", ref: cleanRef,
  });
  if (error) {
    if (error.code === "23505") return { duplicate: true };
    throw new Error(error.message || "Could not save the payment");
  }
  await db.from("shops").update({ paid_until: to, suspended: false, auto_paused_at: null }).eq("id", shop.id);
  await logActivity(db, null, { action: "Plan paid online", type: "client", id: shop.id, name: shop.name, details: `₹${Number(amount).toLocaleString("en-IN")} by ${method}, plan extended to ${niceDate(to)}` });
  // Your payments sheet + an email to you (Google script); or the team email if only Resend is set up.
  if (scriptConfigured()) {
    await notePayment({ date: today, shop: shop.name, area: shop.area || "", amount, method, kind: "plan", from, to, ref: cleanRef, by: "Owner (Pay now)" });
    return { paidUntil: to };
  }
  await sendTeamEmail({
    subject: `💰 ${shop.name} paid ₹${Number(amount).toLocaleString("en-IN")}`,
    key: `planpaid-${cleanRef || shop.id + to}`,
    html: teamEmail({ title: `${shop.name} paid their plan`, tone: "ok", shopId: shop.id,
      lines: [`₹${Number(amount).toLocaleString("en-IN")} paid online (${method}).`, `Plan now runs until ${niceDate(to)}. The invoice is in the admin console.`] }),
  });
  return { paidUntil: to };
}

// What the owner can pay by themselves: 1 month and/or 1 year. The shop's own price is kept for its current cycle
// (custom or founding prices stay as they are); the other cycle comes from the plan's price list. null = not offered.
export async function planChoices(db, shop) {
  const own = Number(shop.plan_amount);
  const cycle = shop.billing_cycle === "yearly" ? "yearly" : "monthly";
  let plan = null;
  if (shop.plan_key) {
    const { data } = await db.from("plans").select("monthly_price, yearly_price").eq("key", shop.plan_key).maybeSingle();
    plan = data || null;
  }
  // AutoPay already takes the monthly amount by itself: no switching to yearly on top of it (it would charge twice).
  let autopay = false;
  if (cycle === "monthly") {
    const { data: ap, error: apErr } = await db.from("shops").select("autopay_status").eq("id", shop.id).maybeSingle();
    autopay = !apErr && ap?.autopay_status === "ACTIVE";
  }
  const ok = (v) => (Number.isInteger(Number(v)) && Number(v) > 0 ? Number(v) : null);
  const monthly = cycle === "monthly" ? ok(own) : ok(plan?.monthly_price);
  const yearly = cycle === "yearly" ? ok(own) : autopay ? null : ok(plan?.yearly_price);
  // A yearly price that isn't cheaper than 12 months isn't worth showing.
  const yearlyOk = yearly && (!monthly || yearly < monthly * 12) ? yearly : cycle === "yearly" ? yearly : null;
  return { cycle, monthly, yearly: yearlyOk, saving: monthly && yearlyOk ? Math.max(0, monthly * 12 - yearlyOk) : 0 };
}

// Asks Cashfree (Paytoken's own account) whether a "Pay now" payment arrived, checks the amount, then records it.
export async function confirmPlanOrder(db, po) {
  if (!po) return false;
  if (po.status === "paid") return true;
  if (po.status !== "awaiting") return false;
  const s = await cashfreeStatusFor(db, null, po.id);
  if (s.status !== "PAID") return false;
  if (Math.round(s.amount * 100) !== po.amount * 100) throw new Error("Paid amount does not match the plan");
  const { data: shop } = await db.from("shops").select("id, name, area, paid_until, billing_cycle, plan_amount").eq("id", po.shop_id).maybeSingle();
  if (!shop) return false;
  // Claim it first, so two confirmations at once can't both record it.
  const { data: claimed } = await db.from("plan_orders").update({ status: "paid", paid_at: new Date().toISOString(), ref: s.ref ? `CF-${s.ref}` : "" })
    .eq("id", po.id).eq("status", "awaiting").select("id");
  if (!claimed?.length) return true;
  // The owner picked the other cycle: from now on the shop is on that cycle and price (renewals, reports, invoices).
  const paidCycle = po.months === 12 ? "yearly" : "monthly";
  if (paidCycle !== (shop.billing_cycle || "monthly") || Number(shop.plan_amount) !== po.amount) {
    await db.from("shops").update({ billing_cycle: paidCycle, plan_amount: po.amount }).eq("id", shop.id);
  }
  await recordPlanCharge(db, shop, { amount: po.amount, months: po.months, ref: s.ref ? `CF-${s.ref}` : `PO-${po.id}`, method: "UPI (Pay now)", note: "Paid by the owner from the dashboard" });
  return true;
}

// ---- Plan payments straight to Paytoken's own UPI ID (no gateway) ----
// The UPI ID is set by the team in Team console → Plans & pricing (admin_settings: plan_upi_id, plan_upi_name).
export async function planUpi(db) {
  const { data } = await db.from("admin_settings").select("key, value").in("key", ["plan_upi_id", "plan_upi_name"]);
  const get = (k) => (data || []).find((r) => r.key === k)?.value || "";
  const vpa = get("plan_upi_id").trim().toLowerCase();
  return /^[a-z0-9._-]{2,200}@[a-z][a-z0-9.-]{1,63}$/.test(vpa) ? { vpa, name: get("plan_upi_name").trim().slice(0, 40) || "Paytoken" } : null;
}

// Team tapped Confirm (they saw the money in Paytoken's bank / UPI app): extend the plan and make the bill. Once only.
export async function confirmUpiClaim(db, claimId, by = "") {
  const { data: c } = await db.from("plan_upi_claims").select("id, shop_id, months, amount, utr, status").eq("id", claimId).maybeSingle();
  if (!c) return { error: "Not found", status: 404 };
  if (c.status === "confirmed") return { ok: true, already: true };
  if (c.status !== "pending") return { error: "This payment was already rejected.", status: 409 };
  const { data: done } = await db.from("plan_upi_claims").update({ status: "confirmed", decided_at: new Date().toISOString(), decided_by: String(by).slice(0, 80) })
    .eq("id", c.id).eq("status", "pending").select("id");
  if (!done?.length) return { ok: true, already: true };
  const { data: shop } = await db.from("shops").select("id, name, area, paid_until, billing_cycle, plan_amount").eq("id", c.shop_id).maybeSingle();
  if (!shop) return { error: "Shop not found", status: 404 };
  const paidCycle = c.months === 12 ? "yearly" : "monthly";
  if (paidCycle !== (shop.billing_cycle || "monthly") || Number(shop.plan_amount) !== c.amount) {
    await db.from("shops").update({ billing_cycle: paidCycle, plan_amount: c.amount }).eq("id", shop.id);
  }
  await recordPlanCharge(db, shop, { amount: c.amount, months: c.months, ref: `UPI-${c.utr}`, method: "UPI (to Paytoken)", note: "Paid by the owner by UPI; checked by the team" });
  return { ok: true };
}
