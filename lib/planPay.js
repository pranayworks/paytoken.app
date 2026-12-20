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

// Asks Cashfree (Paytoken's own account) whether a "Pay now" payment arrived, checks the amount, then records it.
export async function confirmPlanOrder(db, po) {
  if (!po) return false;
  if (po.status === "paid") return true;
  if (po.status !== "awaiting") return false;
  const s = await cashfreeStatusFor(db, null, po.id);
  if (s.status !== "PAID") return false;
  if (Math.round(s.amount * 100) !== po.amount * 100) throw new Error("Paid amount does not match the plan");
  const { data: shop } = await db.from("shops").select("id, name, area, paid_until").eq("id", po.shop_id).maybeSingle();
  if (!shop) return false;
  // Claim it first, so two confirmations at once can't both record it.
  const { data: claimed } = await db.from("plan_orders").update({ status: "paid", paid_at: new Date().toISOString(), ref: s.ref ? `CF-${s.ref}` : "" })
    .eq("id", po.id).eq("status", "awaiting").select("id");
  if (!claimed?.length) return true;
  await recordPlanCharge(db, shop, { amount: po.amount, months: po.months, ref: s.ref ? `CF-${s.ref}` : `PO-${po.id}`, method: "UPI (Pay now)", note: "Paid by the owner from the dashboard" });
  return true;
}
