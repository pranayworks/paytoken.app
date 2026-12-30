import { NextResponse } from "next/server";
import { selectCompat, writeCompat, missingColumn } from "@/lib/dbCompat";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { isUuid } from "@/lib/format";
import { confirmPayment } from "@/lib/payments";
import { cashfreeAskFor } from "@/lib/shopGateway";
import { getCashfreePayments, getCashfreeSession } from "@/lib/cashfree";
import { confirmTablePayment, tableDue } from "@/lib/tablePay";
import { safeEqual } from "@/lib/secure";
import { minutesPerOrder, estimateMinutes } from "@/lib/waitTime";
import { hasFeature } from "@/lib/features";
import { waOrderLink } from "@/lib/waOrder";

export const dynamic = "force-dynamic";
const CANCEL_MS = 60000; // customers can cancel for 1 minute after paying

const COLUMNS =
  "id, shop_id, day, token, items, amount, status, payment_mode, payment_ref, access_code, ready_at, paid_at, cash_received_at, feedback, table_no, pickup_at, session_id, refunded_amount, refunds, discount, created_at, push_sub, notify_phone, requests, request_note, parent_id, shop_msgs, shops(name, google_review_url, payment_mode)";

// The customer's phone reads its own order with the secret code from its link.
export async function GET(req, { params }) {
  const { orderId } = await params;
  const code = new URL(req.url).searchParams.get("c");
  if (!isUuid(orderId) || !code || code.length > 64) return NextResponse.json({ error: "Not found" }, { status: 404 });

  const db = supabaseAdmin();
  const load = () => selectCompat((c) => db.from("orders").select(c).eq("id", orderId).maybeSingle(), COLUMNS, ["cash_received_at", "table_no", "pickup_at", "session_id", "refunded_amount", "refunds", "discount", "push_sub", "notify_phone", "requests", "request_note", "parent_id", "shop_msgs"]);
  let { data: order } = await load();
  if (!order || !safeEqual(order.access_code, code)) return NextResponse.json({ error: "Not found" }, { status: 404 });

  if (order.status === "awaiting_payment" && (order.payment_mode === "phonepe" || order.payment_mode === "cashfree")) {
    try {
      if (await confirmPayment(order)) order = (await load()).data; // now paid: re-read token and PIN
    } catch {
      // Gateway unreachable or amount mismatch: keep waiting; the webhook may still confirm it.
    }
  }
  // Still not paid (Cashfree): ask what happened to the customer's attempts, so the page can say
  // "payment not done" at once instead of "checking…" forever, and show the bank reference (UTR) if there is one.
  let payCheck = null;
  if (order.status === "awaiting_payment" && order.payment_mode === "cashfree") {
    const age = (Date.now() - new Date(order.created_at || Date.now()).getTime()) / 1000;
    payCheck = { state: "none", age: Math.round(age) };
    if (age > 6) {
      try {
        const [sess, pays] = await Promise.all([
          cashfreeAskFor(db, order.shop_id, (c) => getCashfreeSession(order.id, c)).catch(() => null),
          cashfreeAskFor(db, order.shop_id, (c) => getCashfreePayments(order.id, c)).catch(() => []),
        ]);
        const last = pays[0];
        const utr = pays.find((p) => p.utr)?.utr || "";
        if (sess && ["EXPIRED", "TERMINATED", "TERMINATION_REQUESTED"].includes(sess.status)) payCheck = { state: "failed", reason: "expired", utr, age: payCheck.age };
        else if (pays.some((p) => p.status === "SUCCESS")) payCheck = { state: "confirming", utr, age: payCheck.age };
        else if (pays.some((p) => p.status === "PENDING")) payCheck = { state: "pending", utr, age: payCheck.age };
        else if (last && ["FAILED", "USER_DROPPED", "CANCELLED", "VOID"].includes(last.status)) payCheck = { state: "failed", reason: last.status === "USER_DROPPED" ? "dropped" : "failed", msg: last.message, utr, age: payCheck.age, canRetry: sess?.status === "ACTIVE" };
        else payCheck = { state: "none", age: payCheck.age, canRetry: sess?.status === "ACTIVE" };
      } catch { /* keep "none" */ }
    }
  }

  // How many paid orders before this one are still being prepared.
  let ahead = 0;
  let etaMin = null;
  const later = order.pickup_at && new Date(order.pickup_at).getTime() - Date.now() > 20 * 60000;
  if (order.status === "paid" && order.token && !order.ready_at && !later) {
    const { count } = await db
      .from("orders")
      .select("id", { count: "exact", head: true })
      .eq("shop_id", order.shop_id)
      .eq("day", order.day)
      .eq("status", "paid")
      .is("ready_at", null)
      .lt("token", order.token);
    ahead = count || 0;

    // Recent finished orders today, to see how fast this shop is working right now.
    const { data: done } = await db
      .from("orders")
      .select("ready_at, handed_over_at")
      .eq("shop_id", order.shop_id)
      .eq("day", order.day)
      .in("status", ["paid", "handed_over"])
      .gte("paid_at", new Date(Date.now() - 2 * 3600 * 1000).toISOString())
      .order("paid_at", { ascending: false })
      .limit(40);
    const perOrder = minutesPerOrder((done || []).map((d) => d.ready_at || d.handed_over_at).filter(Boolean));
    const waitedMin = order.paid_at ? (Date.now() - new Date(order.paid_at).getTime()) / 60000 : 0;
    etaMin = estimateMinutes({ ahead, perOrder, waitedMin });
  }

  const paid = order.status === "paid" || order.status === "handed_over";
  // Dine-in: the table's running bill so far (every order from this table since it was opened).
  let tableBill = null;
  if (order.session_id) {
    const { data: tab } = await db.from("orders").select("amount, status").eq("session_id", order.session_id);
    const live = (tab || []).filter((x) => x.status === "paid" || x.status === "handed_over");
    // A bill payment started from this table: ask the gateway whether the money really arrived.
    let paying = false;
    const { data: pays, error: payErr } = await db.from("table_payments").select("id, shop_id, amount, mode, status, created_at")
      .eq("session_id", order.session_id).eq("status", "awaiting").gte("created_at", new Date(Date.now() - 30 * 60000).toISOString());
    if (!payErr) for (const p of pays || []) {
      try { if (!(await confirmTablePayment(p)) && p.mode !== "test" && Date.now() - new Date(p.created_at).getTime() < 15 * 60000) paying = true; } catch {}
    }
    const { data: sess } = await db.from("table_sessions").select("status, paid_online, bill_no").eq("id", order.session_id).maybeSingle();
    const due = payErr ? null : await tableDue(db, order.session_id);
    tableBill = {
      orders: live.length, amount: live.reduce((n, x) => n + x.amount, 0), status: sess?.status || "open",
      paidOnline: due ? due.paidOnline : 0, due: due ? due.due : null, paying, canPayOnline: !payErr && ["test", "cashfree", "phonepe"].includes(order.shops?.payment_mode), mode: order.shops?.payment_mode || "",
      billNo: sess?.bill_no || null, paidOnlineDone: !!sess?.paid_online,
    };
  }
  // "Next time, order on WhatsApp": only for counter orders that are paid, if the shop's plan has it.
  let waLink = "";
  if (paid && order.payment_mode !== "table" && !order.table_no) {
    const { data: s, error: sErr } = await db.from("shops").select("id, name, features, wa_order_phone").eq("id", order.shop_id).maybeSingle();
    if (!sErr && s && hasFeature(s, "wa_order")) {
      const bot = process.env.WHATSAPP_TOKEN && process.env.WHATSAPP_PHONE_NUMBER_ID && process.env.WHATSAPP_APP_SECRET ? process.env.WHATSAPP_ORDER_NUMBER : "";
      waLink = waOrderLink({ shopId: s.id, shopName: s.name, shopPhone: s.wa_order_phone, botNumber: bot });
    }
  }
  // Fun token screen (Settings → Customer menu): on unless the owner turned it off (or before database update 067).
  let fun = true, dark = true, games = true;
  try {
    const { data: mo, error: moErr } = await db.from("shops").select("menu_opts").eq("id", order.shop_id).maybeSingle();
    if (!moErr && mo?.menu_opts?.token_fun === false) fun = false;
    if (!moErr && mo?.menu_opts?.dark === false) dark = false;
    if (!moErr && mo?.menu_opts?.games === false) games = false;
  } catch { /* keep defaults */ }
  // Canteen mode (ready step off) and reward points (database update 070). Missing columns: as before.
  let instantReady = false, points = null;
  try {
    const { data: sp, error: spErr } = await db.from("shops").select("id, ready_step, points_on, points_per_100, points_redeem, points_value, points_days").eq("id", order.shop_id).maybeSingle();
    if (!spErr && sp) {
      instantReady = sp.ready_step === false;
      if (sp.points_on === true) {
        const { data: ol } = await db.from("orders").select("loyalty_key, points_used, tip, points_bonus").eq("id", order.id).maybeSingle();
        if (ol?.loyalty_key) {
          const { pointsBalance } = await import("@/lib/points");
          const { pointsRules, pointsEarned } = await import("@/lib/pointsMath");
          const rules = pointsRules(sp);
          const paidNow = ["paid", "handed_over"].includes(order.status) && (order.payment_mode !== "cash" || order.cash_received_at || order.status === "handed_over");
          const bal = await pointsBalance(db, sp, ol.loyalty_key);
          points = { earned: paidNow ? pointsEarned((Number(order.amount) || 0) - (Number(ol.tip) || 0), rules) + (Number(ol.points_bonus) || 0) : 0, used: Number(ol.points_used) || 0,
            balance: bal?.balance ?? null, redeem: rules.redeem, value: rules.value };
        }
      }
    }
  } catch { /* keep defaults */ }
  const readyNow = !!order.ready_at || (instantReady && order.status === "paid");
  return NextResponse.json({
    fun,
    dark,
    games,
    points,
    instantReady,
    payCheck,
    waLink,
    ready: readyNow,
    ahead,
    etaMin,
    shopId: order.shop_id,
    shopName: order.shops?.name || "",
    reviewUrl: order.shops?.google_review_url || "",
    token: order.token,
    status: order.status,
    items: order.items,
    amount: order.amount,
    paymentRef: order.payment_mode === "cash" ? "" : order.payment_ref || "",
    paymentMode: order.payment_mode,
    cashDue: order.payment_mode === "cash" && order.status === "paid" && !order.cash_received_at,
    canRate: paid && !order.feedback,
    feedback: order.feedback || "",
    table: order.table_no || null,
    dineIn: order.payment_mode === "table",
    tableBill: tableBill || null,
    pickupAt: order.pickup_at || null,
    addedTo: !!order.parent_id, // joined an earlier token (same number)
    requests: Array.isArray(order.requests) ? order.requests : [],
    requestNote: order.request_note || "",
    discount: order.discount || 0,
    shopMsgs: Array.isArray(order.shop_msgs) ? order.shop_msgs.slice(-5) : [], // follow-ups from the shop ("ready, come collect")
    alertsOn: !!order.push_sub, // this order will buzz the customer's phone when it's ready
    waAlert: !!order.notify_phone && !!(process.env.WHATSAPP_TOKEN && process.env.WHATSAPP_PHONE_NUMBER_ID),
    createdAt: order.created_at || null,
    refCode: order.id.slice(0, 6).toUpperCase(), // what the customer reads out at the counter if a payment is stuck
    // "Cancel" for one minute after paying, until the kitchen marks it ready (paid online / test, or cash not yet paid).
    cancelUntil: order.status === "paid" && !order.ready_at && order.paid_at && !order.session_id && !order.table_no
      && (["cashfree", "test"].includes(order.payment_mode) || (order.payment_mode === "cash" && !order.cash_received_at))
      && !(order.discount > 0 && order.amount === 0)
      ? new Date(new Date(order.paid_at).getTime() + CANCEL_MS).toISOString() : null,
    // Items that ran out after paying: what went back, and how (online = to their UPI, cash = at the counter, unpaid = pay less).
    refund: order.refunded_amount > 0 ? { amount: order.refunded_amount, items: (order.refunds || []).flatMap((r) => r.items || []).map((x) => ({ name: x.name, qty: x.qty })), how: [...new Set((order.refunds || []).map((r) => r.how))], byCustomer: (order.refunds || []).some((r) => r.by === "customer") } : null,
  });
}
