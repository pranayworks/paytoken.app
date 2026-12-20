import "server-only";
import { addMonths, indiaToday } from "@/lib/dates";
import { logActivity } from "@/lib/activity";
import { niceDate } from "@/lib/renewal";
import { notePayment } from "@/lib/googleScript";
import { writeCompat } from "@/lib/dbCompat";

// AutoPay = the shop's Paytoken plan fee, charged by Cashfree every month/year after the owner approves once.
export const AUTOPAY_COLS = ["autopay_subscription_id", "autopay_session_id", "autopay_key", "autopay_status", "autopay_amount", "autopay_next_date", "autopay_note", "autopay_updated_at"];

// Plain-English status for the admin card and the owner's link page.
export const AUTOPAY_LABEL = {
  NONE: "Not set up",
  INITIALIZED: "Waiting for the owner to approve",
  LINK_SENT: "Waiting for the owner to approve",
  BANK_APPROVAL_PENDING: "Approved, waiting for the bank",
  ACTIVE: "AutoPay on",
  ON_HOLD: "On hold (last charge failed)",
  PAYMENT_FAILED: "Last charge failed",
  CUSTOMER_PAUSED: "Paused by the owner",
  CUSTOMER_CANCELLED: "Cancelled by the owner",
  CANCELLED: "Cancelled",
  COMPLETED: "Ended",
  EXPIRED: "Link expired",
  LINK_EXPIRED: "Link expired",
};
export const autopayLabel = (s) => AUTOPAY_LABEL[s] || s || "Not set up";

// Records one successful AutoPay charge exactly like the team's "Record payment" button:
// a payment row (with an invoice number from the database), plan extended by one cycle, shop un-paused.
// `ref` is Cashfree's payment id: the same charge reported twice is only recorded once.
export async function recordAutopayCharge(db, shop, { amount, ref, paidOn }) {
  const cleanRef = String(ref || "").slice(0, 120);
  if (cleanRef) {
    const { data: seen } = await db.from("client_payments").select("id").eq("ref", cleanRef).limit(1);
    if (seen?.length) return { duplicate: true }; // already recorded (webhook retry)
  }
  const months = shop.billing_cycle === "yearly" ? 12 : 1;
  const today = indiaToday();
  const from = shop.paid_until && shop.paid_until > today ? shop.paid_until : today;
  const to = addMonths(from, months);
  const { error } = await db.from("client_payments").insert({
    shop_id: shop.id, amount, paid_on: paidOn || today, method: "AutoPay", note: "Charged automatically by AutoPay",
    period_from: from, period_to: to, kind: "plan", ref: cleanRef,
  });
  if (error) {
    if (error.code === "23505") return { duplicate: true }; // already recorded (webhook retry)
    throw new Error(error.message || "Could not save the AutoPay payment");
  }
  await notePayment({ date: paidOn || today, shop: shop.name, area: shop.area || "", amount, method: "AutoPay", kind: "plan", from, to, ref: cleanRef, by: "AutoPay" });
  await writeCompat((row) => db.from("shops").update(row).eq("id", shop.id),
    { paid_until: to, suspended: false, auto_paused_at: null, autopay_status: "ACTIVE", autopay_note: "", autopay_updated_at: new Date().toISOString() }, ["auto_paused_at"]);
  await logActivity(db, null, { action: "AutoPay payment", type: "client", id: shop.id, name: shop.name, details: `₹${Number(amount).toLocaleString("en-IN")} charged, plan extended to ${niceDate(to)}` });
  return { paidUntil: to };
}
