import { NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { shopUser } from "@/lib/accounts";
import { isUuid } from "@/lib/format";
import { cashfreeRefundFor } from "@/lib/shopGateway";
import { missingColumn } from "@/lib/dbCompat";

export const dynamic = "force-dynamic";
const fail = (error, status = 400, code = "") => NextResponse.json({ error, ...(code ? { code } : {}) }, { status });
const WHO = ["owner", "manager", "cashier", "waiter"]; // kitchen marks things sold out; money goes through the counter

// POST { lines: [{ i, qty }], cashBack? }
// An item ran out after the customer paid. Takes those items off the order and gives the money back:
//   paid online  → straight back to the customer's UPI / card (Cashfree refund)
//   paid in cash → the screen tells staff how much cash to hand back
//   not paid yet → the customer simply pays less
// cashBack: true = Cashfree couldn't refund, staff gave the money back in cash instead.
export async function POST(req, { params }) {
  const { shopId, orderId } = await params;
  if (!isUuid(shopId) || !isUuid(orderId)) return fail("Invalid request");
  const db = supabaseAdmin();
  const me = await shopUser(req, db, shopId, "id, name, owner_id, payment_mode");
  if (!me) return fail("Please sign in again.", 401);
  if (!WHO.includes(me.role)) return fail("Ask the counter or the owner to do refunds.", 403);
  const b = await req.json().catch(() => ({}));

  const { data: o, error } = await db.from("orders").select("id, shop_id, token, items, amount, status, payment_mode, cash_received_at, refunded_amount, refunds").eq("id", orderId).eq("shop_id", shopId).maybeSingle();
  if (error && missingColumn(error)) return fail("Please ask Paytoken to run the latest database update (041).", 503);
  if (!o) return fail("Order not found", 404);
  if (o.status !== "paid") return fail(`Token #${o.token} is already ${o.status === "handed_over" ? "handed over" : o.status}. Refunds are only for orders still waiting.`);

  const items = (Array.isArray(o.items) ? o.items : []).map((x) => ({ ...x }));
  const picked = new Map();
  for (const l of Array.isArray(b.lines) ? b.lines.slice(0, 50) : []) {
    const i = Number(l?.i), q = Number(l?.qty);
    if (!Number.isInteger(i) || !items[i] || !Number.isInteger(q) || q < 1) continue;
    picked.set(i, Math.min((picked.get(i) || 0) + q, items[i].qty));
  }
  if (!picked.size) return fail("Pick which item ran out.");
  const back = [];
  let amount = 0;
  for (const [i, q] of picked) {
    const it = items[i];
    const price = Math.max(0, Number(it.price) || 0);
    back.push({ name: it.name, qty: q, amount: q * price });
    amount += q * price;
    it.qty -= q;
    it.refunded = (it.refunded || 0) + q;
  }
  amount = Math.min(amount, o.amount);
  const allGone = items.every((x) => x.qty <= 0);
  if (allGone) amount = o.amount; // nothing left: everything they paid goes back

  // How the money goes back.
  let how;
  let refundRef = "", refundStatus = "";
  if (o.payment_mode === "cashfree") {
    if (b.cashBack === true) how = "cash";
    else {
      try {
        const rid = `PT${o.id.replace(/-/g, "").slice(0, 16)}${(Array.isArray(o.refunds) ? o.refunds.length : 0) + 1}`;
        const r = await cashfreeRefundFor(db, shopId, o.id, { amount, refundId: rid, note: `${back.map((x) => x.name).join(", ")} not available` });
        how = "online"; refundRef = r.ref || rid; refundStatus = r.status;
      } catch (e) {
        return NextResponse.json({ error: `Cashfree couldn't refund ₹${amount} right now (${String(e.message || "").slice(0, 80)}). You can give ₹${amount} back in cash instead.`, code: "refundFailed", amount }, { status: 502 });
      }
    }
  } else if (o.payment_mode === "test") how = "test";
  else if (o.payment_mode === "cash" || o.payment_mode === "table") how = o.cash_received_at ? "cash" : "unpaid";
  else how = "cash"; // any other way the customer paid: hand it back at the counter

  const entry = { at: new Date().toISOString(), by: me.user.email?.endsWith("@staff.paytoken.app") ? `📱 ${me.user.email.split("@")[0]}` : me.user.email || "", role: me.role, items: back, amount, how, ref: refundRef, status: refundStatus };
  const patch = {
    items, amount: o.amount - amount, refunded_amount: (o.refunded_amount || 0) + amount,
    refunds: [...(Array.isArray(o.refunds) ? o.refunds : []), entry],
    ...(allGone ? { status: "cancelled" } : {}),
  };
  const { error: upErr } = await db.from("orders").update(patch).eq("id", o.id).eq("status", "paid");
  if (upErr) {
    // The money already went back online: say so plainly, so nobody refunds twice.
    return fail(how === "online" ? `₹${amount} was refunded to the customer, but the order couldn't be updated. Don't refund again; tell Paytoken.` : "Couldn't save. Please try again.", 500);
  }
  const say = how === "online" ? `₹${amount} is going back to the customer's UPI / card (reaches in 3–5 working days).`
    : how === "cash" ? `Give ₹${amount} back to the customer in cash.`
    : how === "unpaid" ? `Customer now pays ₹${o.amount - amount}${allGone ? " (nothing: order cancelled)" : ""}.`
    : `Test order: ₹${amount} taken off.`;
  return NextResponse.json({ ok: true, how, amount, left: o.amount - amount, cancelled: allGone, message: say });
}
