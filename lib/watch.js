import "server-only";
import { confirmPayment } from "@/lib/payments";
import { confirmTablePayment } from "@/lib/tablePay";
import { teamEmail, sendTeamEmail } from "@/lib/teamEmail";
import { claim } from "@/lib/alerts";

const rupees = (n) => `₹${Number(n || 0).toLocaleString("en-IN")}`;
const within = (ms, p) => Promise.race([p, new Promise((_, no) => setTimeout(() => no(new Error("timeout")), ms))]);

// Payment watch (runs every 5 minutes from the health check):
// orders still "waiting for payment" 5 minutes to 3 hours after they were made are checked with Cashfree.
// Paid ones are confirmed now (the shop gets the order and the customer their token), and the team is told.
// A paid amount that doesn't match the order is never confirmed; the team is told to look.
export async function paymentWatch(db) {
  const now = Date.now();
  const from = new Date(now - 3 * 3600000).toISOString(), to = new Date(now - 5 * 60000).toISOString();
  const out = { checked: 0, fixed: [], wrong: [] };
  const { data: orders } = await db.from("orders").select("id, shop_id, status, payment_mode, amount, token, created_at")
    .eq("status", "awaiting_payment").eq("payment_mode", "cashfree").gte("created_at", from).lte("created_at", to).order("created_at").limit(15);
  const { data: pays } = await db.from("table_payments").select("id, shop_id, session_id, amount, mode, status, created_at")
    .eq("status", "awaiting").eq("mode", "cashfree").gte("created_at", from).lte("created_at", to).order("created_at").limit(10);

  await Promise.all([
    ...(orders || []).map(async (o) => {
      out.checked += 1;
      try { const token = await within(7000, confirmPayment(o)); if (token) out.fixed.push({ kind: "order", id: o.id, shop: o.shop_id, amount: o.amount, token }); }
      catch (e) { if (/does not match/i.test(e.message)) out.wrong.push({ kind: "order", id: o.id, shop: o.shop_id, amount: o.amount }); }
    }),
    ...(pays || []).map(async (p) => {
      out.checked += 1;
      try { if (await within(7000, confirmTablePayment(p))) out.fixed.push({ kind: "table bill", id: p.id, shop: p.shop_id, amount: p.amount }); }
      catch (e) { if (/does not match/i.test(e.message)) out.wrong.push({ kind: "table bill", id: p.id, shop: p.shop_id, amount: p.amount }); }
    }),
  ]);
  if (!out.fixed.length && !out.wrong.length) return out;

  const ids = [...new Set([...out.fixed, ...out.wrong].map((x) => x.shop))];
  const { data: shops } = await db.from("shops").select("id, name").in("id", ids);
  const name = (id) => shops?.find((s) => s.id === id)?.name || "a shop";
  for (const f of out.fixed) {
    await sendTeamEmail({
      subject: `⚠️ Paid ${f.kind} confirmed late at ${name(f.shop)} (${rupees(f.amount)})`,
      html: teamEmail({ title: `A customer paid but the ${f.kind} hadn't confirmed`, tone: "bad", shopId: f.shop, lines: [
        `Shop: ${name(f.shop)}`, `Amount: ${rupees(f.amount)}${f.token ? ` · token #${f.token}` : ""}`,
        "Cashfree says it was paid, but Paytoken never got the confirmation (the customer may have closed the page, or Cashfree's message didn't arrive).",
        "Paytoken has now confirmed it, so the order shows on the shop's Live orders screen. If this keeps happening, check the shop's Cashfree webhook.",
      ] }),
      key: `late-${f.id}`,
    });
  }
  for (const w of out.wrong) {
    if (!(await claim(db, `wrong-amount-${w.id}`, 24 * 60))) continue;
    await sendTeamEmail({
      subject: `🚨 Paid amount doesn't match at ${name(w.shop)}`,
      html: teamEmail({ title: "Paid amount doesn't match the order", tone: "bad", shopId: w.shop, lines: [
        `Shop: ${name(w.shop)} · ${w.kind} of ${rupees(w.amount)}`, "Cashfree shows a payment with a different amount. Paytoken did NOT give a token. Check this payment in the shop's Cashfree dashboard.",
      ] }),
      key: `wrong-${w.id}`,
    });
  }
  return out;
}
