// Plain words for the owner's plan card: AutoPay status, or when the plan renews.
const niceDay = (d) => (d ? new Date(`${d}T12:00:00+05:30`).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" }) : "");

// One line under "Your plan": AutoPay status, or the renewal date when AutoPay isn't on.
// tr: optional translator, tr("English with {name}", { name }) (the owner dashboard passes Telugu / Hindi).
const plain = (s, v) => (v ? s.replace(/\{(\w+)\}/g, (m, k) => (k in v ? String(v[k]) : m)) : s);
export function autopayLine(shop, tr = plain) {
  const st = shop.autopay_status || "NONE";
  const amount = shop.autopay_amount ? ` ₹${Number(shop.autopay_amount).toLocaleString("en-IN")}` : "";
  if (st === "ACTIVE") {
    const next = niceDay(shop.autopay_next_date || shop.paid_until);
    return { tone: "ok", text: next ? tr("🔁 AutoPay on · next charge{amount} on {next}. Your bank sends an SMS before each charge.", { amount, next }) : tr("🔁 AutoPay on. Your bank sends an SMS before each charge.") };
  }
  if (st === "INITIALIZED" || st === "LINK_SENT") return { tone: "wait", text: tr("🔁 AutoPay: waiting for your approval. Open the AutoPay link we sent you on WhatsApp.") };
  if (st === "BANK_APPROVAL_PENDING") return { tone: "wait", text: tr("🔁 AutoPay approved. Waiting for your bank to confirm.") };
  if (["ON_HOLD", "PAYMENT_FAILED"].includes(st)) return { tone: "bad", text: tr("⚠️ AutoPay: the last charge failed. Please keep money in your account or contact us.") };
  if (st === "CUSTOMER_PAUSED") return { tone: "bad", text: tr("⏸️ AutoPay is paused from your UPI app.") };
  const renew = niceDay(shop.paid_until);
  return renew ? { tone: "", text: tr("Renews on {date}. Ask us to switch on AutoPay so it's paid automatically.", { date: renew }) } : null;
}

