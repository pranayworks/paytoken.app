import "server-only";
import { randomBytes } from "node:crypto";
import { safeEqual } from "@/lib/secure";
import { writeCompat } from "@/lib/dbCompat";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { createCashfreeOrder, cashfreeEnv } from "@/lib/cashfree";
import { payRoute, payStartFailed, cashfreeStatusFor } from "@/lib/shopGateway";
import { createPayment, phonepeConfigured, getPaymentStatus } from "@/lib/phonepe";

// Paying the table bill from the table QR. The table is marked paid ONLY by table_pay_confirm, which we
// call after asking the gateway itself whether the money arrived and checking the amount.
const PENDING_MIN = 15; // a started payment blocks new orders and a second payment for this long

const isMobile = (p) => typeof p === "string" && /^[6-9]\d{9}$/.test(p);

export async function pendingPayment(db, sessionId) {
  const since = new Date(Date.now() - PENDING_MIN * 60000).toISOString();
  const { data, error } = await db.from("table_payments").select("id, shop_id, amount, mode, status, created_at")
    .eq("session_id", sessionId).eq("status", "awaiting").gte("created_at", since).order("created_at", { ascending: false }).limit(1);
  if (error) return null;
  return data?.[0] || null;
}

// What is still to pay on a table (all its orders minus what was already paid online).
export async function tableDue(db, sessionId) {
  const [{ data: tab }, { data: pays }, { data: sess }] = await Promise.all([
    db.from("orders").select("amount, status").eq("session_id", sessionId),
    db.from("table_payments").select("amount, status").eq("session_id", sessionId),
    db.from("table_sessions").select("id, shop_id, status, bill_no, table_no, paid_online").eq("id", sessionId).maybeSingle(),
  ]);
  const total = (tab || []).filter((x) => x.status === "paid" || x.status === "handed_over").reduce((n, x) => n + x.amount, 0);
  const paidOnline = (pays || []).filter((p) => p.status === "paid").reduce((n, p) => n + p.amount, 0);
  return { session: sess, total, paidOnline, due: Math.max(0, total - paidOnline) };
}

// How much one person pays, for a split bill:
//  full  → everything still unpaid on the table
//  mine  → only the orders this phone placed (each proved by its own secret code), minus any already paid
//  equal → the bill divided by the number of people (rounded up to the rupee), never more than what's left
// Returns { amount, orderIds } or { error, code }.
export async function shareOf(db, session, { share = "full", mine = [], people = 0 } = {}) {
  const { total, due } = await tableDue(db, session.id);
  if (due <= 0) return { error: "Nothing to pay yet.", code: "nothingDue" };
  if (share === "equal") {
    const n = Number(people);
    if (!Number.isInteger(n) || n < 2 || n > 30) return { error: "Choose how many people are sharing (2 to 30).", code: "people" };
    return { amount: Math.min(due, Math.ceil(total / n)), orderIds: [] };
  }
  if (share === "mine") {
    const list = Array.isArray(mine) ? mine.filter((m) => m && isUuidLike(m.id) && typeof m.code === "string").slice(0, 40) : [];
    if (!list.length) return { error: "This phone hasn't ordered anything at this table.", code: "noMine" };
    const { data: rows } = await db.from("orders").select("id, access_code, amount, status, session_id").in("id", list.map((m) => m.id));
    const proved = (rows || []).filter((o) => o.session_id === session.id && (o.status === "paid" || o.status === "handed_over")
      && list.some((m) => m.id === o.id && safeEqual(o.access_code, m.code)));
    if (!proved.length) return { error: "This phone hasn't ordered anything at this table.", code: "noMine" };
    // Orders already covered by someone's "only my items" payment (paid, or being paid right now).
    const since = new Date(Date.now() - PENDING_MIN * 60000).toISOString();
    const { data: pays } = await db.from("table_payments").select("order_ids, status, created_at").eq("session_id", session.id);
    const covered = new Set((pays || []).filter((p) => p.status === "paid" || (p.status === "awaiting" && p.created_at >= since)).flatMap((p) => p.order_ids || []));
    const left = proved.filter((o) => !covered.has(o.id));
    const amount = Math.min(due, left.reduce((n, o) => n + o.amount, 0));
    if (amount <= 0) return { error: "Your items are already paid.", code: "minePaid" };
    return { amount, orderIds: left.map((o) => o.id) };
  }
  return { amount: due, orderIds: [] };
}
const isUuidLike = (v) => typeof v === "string" && /^[0-9a-f-]{36}$/i.test(v);

// Starts a payment for the table bill (all of it, or one person's share). Returns what the phone needs to open the payment page.
export async function startTablePay({ order, phone, site, split = {} }) {
  const db = supabaseAdmin();
  const { data: shop } = await db.from("shops").select("id, name, owner_id, payment_mode, cf_vendor_id, cf_vendor_status, split_percent").eq("id", order.shop_id).single();
  const mode = shop?.payment_mode;
  if (!["test", "cashfree", "phonepe"].includes(mode)) return { error: "Online bill payment is not set up for this shop. Please pay at the counter.", code: "notSetUp", status: 503 };
  const route = mode === "cashfree" ? await payRoute(db, shop) : null;
  if (route?.down) return { error: "Online payment is not working at this shop right now. Please pay at the counter.", code: "payDown", status: 503 };
  if (mode === "phonepe" && !phonepeConfigured()) return { error: "Online payment is not set up yet. Please pay at the counter.", code: "notSetUp", status: 503 };
  if (mode === "cashfree" && !isMobile(phone)) return { error: "Please enter a valid 10-digit mobile number.", code: "phone", status: 400 };

  const { session, due } = await tableDue(db, order.session_id);
  if (!session) return { error: "This table bill was not found.", code: "notFound", status: 404 };
  if (session.status === "paid" || session.status === "closed") return { error: "This table's bill is already paid.", code: "tablePaid", status: 409 };
  if (due <= 0) return { error: "Nothing to pay yet.", code: "nothingDue", status: 409 };
  const pending = await pendingPayment(db, session.id);
  if (pending?.mode === "test") await db.from("table_payments").update({ status: "failed" }).eq("id", pending.id); // test mode: just start again
  else if (pending) return { error: "A payment for this table was just started. Please finish it, or wait a few minutes.", code: "billPaying", status: 409 };

  // Number and freeze the bill so the amount can't change while the customer pays.
  const { error: frzErr } = await db.rpc("table_freeze_bill", { p_session: session.id });
  if (frzErr) return { error: "Could not prepare the bill. Please ask the staff.", code: "failed", status: 500 };
  const part = await shareOf(db, session, split);
  if (part.error) return { error: part.error, code: part.code, status: 409 };
  const share = ["mine", "equal"].includes(split.share) ? split.share : "full";

  const { data: pay, error } = await writeCompat((row) => db.from("table_payments").insert(row).select("id, access_code, amount").single(),
    { shop_id: shop.id, session_id: session.id, amount: part.amount, mode, status: "awaiting", share, order_ids: part.orderIds }, ["share", "order_ids"]);
  if (error || !pay) return { error: "Could not start the payment.", code: "failed", status: 500 };

  const returnUrl = `${site}/s/${order.shop_id}/o/${order.id}?c=${order.access_code}&bill=1`;
  try {
    if (mode === "test") return { ok: { paymentId: pay.id, mode: "test", amount: pay.amount } };
    if (mode === "cashfree") {
      const cf = await createCashfreeOrder({
        orderId: pay.id, amountRupees: pay.amount, phone, returnUrl, notifyUrl: `${site}/api/cashfree/webhook`,
        creds: route.creds, split: route.split,
      });
      return { ok: { paymentId: pay.id, mode: "cashfree", amount: pay.amount, paymentSessionId: cf.paymentSessionId, cashfreeEnv: cashfreeEnv() } };
    }
    const pp = await createPayment({ orderId: pay.id, amountRupees: pay.amount, redirectUrl: returnUrl });
    return { ok: { paymentId: pay.id, mode: "phonepe", amount: pay.amount, redirectUrl: pp.redirectUrl } };
  } catch (e) {
    await db.from("table_payments").update({ status: "failed" }).eq("id", pay.id);
    if (mode === "cashfree" && await payStartFailed(db, route, e, shop.name)) return { error: "Online payment is not working at this shop right now. Please pay at the counter.", code: "payDown", status: 503 };
    return { error: "Payment could not start. Please try again.", code: "failed", status: 502 };
  }
}

// Asks the gateway whether this bill payment really arrived, checks the amount, then marks the table paid.
// Returns true when confirmed now or before.
export async function confirmTablePayment(pay) {
  if (!pay) return false;
  if (pay.status === "paid") return true;
  if (pay.status !== "awaiting") return false;
  let ref = null;
  if (pay.mode === "cashfree") {
    const s = await cashfreeStatusFor(supabaseAdmin(), pay.shop_id, pay.id);
    if (s.status !== "PAID") return false;
    if (Math.round(s.amount * 100) !== pay.amount * 100) throw new Error("Paid amount does not match the bill");
    ref = s.ref ? `CF-${s.ref}` : "CASHFREE";
  } else if (pay.mode === "phonepe") {
    const s = await getPaymentStatus(pay.id);
    if (s.state !== "COMPLETED") return false;
    if (s.amountPaise !== pay.amount * 100) throw new Error("Paid amount does not match the bill");
    ref = s.transactionId || "PHONEPE";
  } else return false; // test payments are confirmed only through the test button
  const { error } = await supabaseAdmin().rpc("table_pay_confirm", { p_payment: pay.id, p_ref: ref });
  if (error) throw error;
  return true;
}

// TEST MODE ONLY: pretend the bill was paid.
export async function testConfirm(pay) {
  const { error } = await supabaseAdmin().rpc("table_pay_confirm", { p_payment: pay.id, p_ref: "TEST-" + randomBytes(4).toString("hex").toUpperCase() });
  if (error) throw error;
}
