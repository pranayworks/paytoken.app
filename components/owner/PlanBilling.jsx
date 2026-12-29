"use client";
import { useCallback, useEffect, useState } from "react";
import { supabaseBrowser } from "@/lib/supabaseBrowser";
import { openCashfreeCheckout } from "@/lib/cashfreeCheckout";
import { addMonths, planState } from "@/lib/dates";
import { rupees } from "@/lib/format";
import { useTr } from "@/components/owner/OwnerShell";

const isMobile = (p) => /^[6-9]\d{9}$/.test(p || "");
const today = () => new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
const nice = (d) => (d ? new Date(`${d}T12:00:00+05:30`).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" }) : "—");

async function api(path, { method = "GET", body } = {}) {
  const { data } = await supabaseBrowser().auth.getSession();
  const r = await fetch(path, { method, cache: "no-store", headers: { Authorization: `Bearer ${data.session?.access_token || ""}`, ...(body ? { "Content-Type": "application/json" } : {}) }, body: body ? JSON.stringify(body) : undefined });
  return r;
}

// "Your plan & billing" (owner only): plan, price, paid until, status; Pay / Renew any time for 1 month or 1 year
// (time is added after the current end date, nothing is lost); past Paytoken payments with a PDF bill for each.
// After paying, Cashfree brings the owner back to Overview, where the payment is checked and the date updates.
export default function PlanBilling({ shop }) {
  const tr = useTr();
  const [open, setOpen] = useState(false);
  const [choices, setChoices] = useState(null);
  const [bills, setBills] = useState(null);
  const [phone, setPhone] = useState("");
  const [askPhone, setAskPhone] = useState(false);
  const [busy, setBusy] = useState("");
  const [msg, setMsg] = useState(null);
  const [upiStep, setUpiStep] = useState(null); // { cycle, amount, link, qr }
  const [utr, setUtr] = useState("");
  const owner = (shop.role || "owner") === "owner";

  const loadBills = useCallback(async () => {
    const r = await api(`/api/shops/${shop.id}/plan-bills`).catch(() => null);
    const j = r?.ok ? await r.json().catch(() => null) : null;
    setBills(j?.bills || []);
  }, [shop.id]);
  useEffect(() => { if (owner && !shop.is_demo) loadBills(); }, [owner, shop.is_demo, loadBills]);
  const loadChoices = useCallback(() => api(`/api/shops/${shop.id}/plan-pay?choices=1`).then((r) => (r.ok ? r.json() : null)).then((j) => j && setChoices(j)).catch(() => {}), [shop.id]);
  useEffect(() => { if (owner && !shop.is_demo) loadChoices(); }, [owner, shop.is_demo, loadChoices]);
  useEffect(() => {
    if (!open || choices) return;
    api(`/api/shops/${shop.id}/plan-pay?choices=1`).then((r) => (r.ok ? r.json() : null)).then((j) => setChoices(j || { monthly: Number(shop.plan_amount) || null })).catch(() => setChoices({ monthly: Number(shop.plan_amount) || null }));
  }, [open, choices, shop.id, shop.plan_amount]);
  if (!owner) return null;

  const amount = Number(shop.plan_amount) || 0;
  const cycle = shop.billing_cycle === "yearly" ? "year" : "month";
  const state = shop.suspended ? "paused" : planState(shop.paid_until);
  const days = shop.paid_until ? Math.round((new Date(`${shop.paid_until}T12:00:00+05:30`) - new Date(`${today()}T12:00:00+05:30`)) / 86400000) : null;
  const autopay = shop.autopay_status === "ACTIVE";
  const chip = state === "paused" ? ["bad", tr("Paused")] : state === "overdue" ? ["bad", tr("Plan ended")] : days !== null && days <= 7 ? ["warn", tr("Renews in {n} days", { n: Math.max(0, days) })] : shop.paid_until ? ["ok", tr("Active")] : ["muted", tr("No end date")];
  // Paying now adds time after the current end (or from today if it has already ended).
  const from = shop.paid_until && shop.paid_until > today() ? shop.paid_until : today();
  const until = (months) => nice(addMonths(from, months));

  // Straight to Paytoken's UPI ID: open the UPI app (or show a QR on a computer), then send the UPI reference.
  const startUpi = async (which) => {
    const amt = choices?.[which];
    if (!choices?.upi || !amt) return;
    const q = new URLSearchParams({ pa: choices.upi.vpa, pn: choices.upi.name, am: Number(amt).toFixed(2), cu: "INR", tn: `Paytoken plan ${shop.name}`.slice(0, 50) }).toString().replace(/\+/g, "%20");
    const link = `upi://pay?${q}`;
    let qr = "";
    try { qr = await (await import("qrcode")).toDataURL(link, { margin: 1, width: 240 }); } catch {}
    setUtr(""); setMsg(null); setUpiStep({ cycle: which, amount: amt, link, qr });
  };
  const sendUtr = async () => {
    const u = utr.replace(/\D/g, "");
    if (u.length !== 12) return setMsg({ ok: false, text: tr("Type the 12-digit UPI reference number (UTR) from your UPI app.") });
    setBusy("utr"); setMsg(null);
    const r = await api(`/api/shops/${shop.id}/plan-pay`, { method: "POST", body: { action: "upiClaim", cycle: upiStep.cycle, utr: u } }).catch(() => null);
    const j = r ? await r.json().catch(() => ({})) : {};
    setBusy("");
    if (!r?.ok) return setMsg({ ok: false, text: tr(j.error || "Could not save. Please try again.") });
    setUpiStep(null); setOpen(false);
    setMsg({ ok: true, text: tr("Thank you! Paytoken will check your payment and extend your plan, usually within a few hours. Your QR keeps working meanwhile.") });
    loadChoices();
  };

  const pay = async (which) => {
    if (askPhone && !isMobile(phone)) return setMsg({ ok: false, text: tr("Please enter your 10-digit mobile number.") });
    setBusy(which); setMsg(null);
    try {
      const r = await api(`/api/shops/${shop.id}/plan-pay`, { method: "POST", body: { cycle: which, ...(askPhone ? { phone } : {}) } });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) { if (j.code === "phone") setAskPhone(true); throw new Error(j.error || "Payment could not start. Please try again."); }
      await openCashfreeCheckout({ paymentSessionId: j.paymentSessionId, env: j.cashfreeEnv });
    } catch (e) { setMsg({ ok: false, text: tr(e.message) }); }
    setBusy("");
  };
  const bill = async (b) => {
    setBusy(b.id);
    try {
      const r = await api(`/api/shops/${shop.id}/plan-bills?id=${b.id}`);
      if (!r.ok) { const j = await r.json().catch(() => ({})); throw new Error(j.error || "Could not get the bill."); }
      const name = (r.headers.get("content-disposition") || "").match(/filename="([^"]+)"/)?.[1] || "paytoken-bill.pdf";
      const url = URL.createObjectURL(await r.blob());
      const a = Object.assign(document.createElement("a"), { href: url, download: name });
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 10000);
    } catch (e) { setMsg({ ok: false, text: tr(e.message) }); }
    setBusy("");
  };

  return (
    <section className="card plan-bill" id="plan">
      <div className="plan-bill-head">
        <div>
          <span className="plan-bill-label">{tr("Your plan")}</span>
          <h3>{shop.plan_name || tr("Paytoken plan")}</h3>
          <p>{amount > 0 ? `${rupees(amount)} / ${tr(cycle)}` : tr("Price not set yet")} · {tr("Paid until {date}", { date: nice(shop.paid_until) })}</p>
        </div>
        <span className={`plan-chip ${chip[0]}`}>{chip[1]}</span>
      </div>
      {choices?.pendingUpi && <p className="plan-note wait">⏳ {tr("Your UPI payment of {amount} is being checked by Paytoken. Your plan will update soon.", { amount: rupees(choices.pendingUpi.amount) })}</p>}
      {autopay && <p className="plan-note ok">🔁 {tr("AutoPay is on. Your plan renews by itself each month.")}</p>}
      {!shop.is_demo && amount > 0 && !open && !choices?.pendingUpi && (!autopay || state === "overdue" || state === "paused") && (
        <button type="button" className="btn btn-red plan-bill-cta" onClick={() => setOpen(true)}>
          {state === "overdue" || state === "paused" ? tr("Pay now to continue") : tr("Pay / Renew plan")}
        </button>
      )}
      {open && upiStep && (
        <div className="plan-pay-box">
          <b>{tr("Pay {amount} by UPI to Paytoken", { amount: rupees(upiStep.amount) })}</b>
          <span className="plan-upi-to">{tr("To")}: <strong>{choices.upi.vpa}</strong> ({choices.upi.name})</span>
          <a className="btn btn-red plan-bill-cta" href={upiStep.link}>📲 {tr("Open UPI app")}</a>
          {upiStep.qr && <div className="plan-qr"><img src={upiStep.qr} alt={tr("UPI QR to pay {amount}", { amount: rupees(upiStep.amount) })} width={180} height={180} /><small>{tr("Or scan with any UPI app")}</small></div>}
          <label className="plan-phone">{tr("After paying, type the 12-digit UPI reference number (UTR)")}
            <input inputMode="numeric" maxLength={12} value={utr} onChange={(e) => setUtr(e.target.value.replace(/\D/g, "").slice(0, 12))} placeholder="123456789012" />
          </label>
          <div className="row" style={{ gap: 8 }}>
            <button type="button" className="btn btn-ok" disabled={busy === "utr" || utr.length !== 12} onClick={sendUtr}>{busy === "utr" ? tr("Sending…") : `✅ ${tr("I've paid")}`}</button>
            <button type="button" className="btn-soft" onClick={() => setUpiStep(null)}>{tr("Back")}</button>
          </div>
          <p className="plan-safe">{tr("Find the UTR in your UPI app: open the payment → \"UPI Ref No\" / \"UTR\". Paytoken checks it and makes your bill.")}</p>
        </div>
      )}
      {open && !upiStep && (
        <div className="plan-pay-box">
          <b>{tr("Choose how long")}</b>
          {!choices ? <p className="muted">{tr("Loading…")}</p> : (
            <div className="plan-pick">
              {choices.monthly > 0 && (
                <button type="button" className="btn plan-pick-btn" disabled={!!busy} onClick={() => (choices.upi ? startUpi("monthly") : pay("monthly"))}>
                  <span>{busy === "monthly" ? tr("Opening payment…") : tr("Pay for 1 month")}</span>
                  <strong>{rupees(choices.monthly)}</strong>
                  <small>{tr("Plan runs until {date}", { date: until(1) })}</small>
                </button>
              )}
              {choices.yearly > 0 && (
                <button type="button" className="btn btn-red plan-pick-btn" disabled={!!busy} onClick={() => (choices.upi ? startUpi("yearly") : pay("yearly"))}>
                  <span>{busy === "yearly" ? tr("Opening payment…") : tr("Pay for 1 year")}</span>
                  <strong>{rupees(choices.yearly)}</strong>
                  {choices.saving > 0 && <em>{tr("Save {amount}", { amount: rupees(choices.saving) })}</em>}
                  <small>{tr("Plan runs until {date}", { date: until(12) })}</small>
                </button>
              )}
            </div>
          )}
          {askPhone && (
            <label className="plan-phone">{tr("Your mobile number (for the UPI payment)")}
              <input type="tel" inputMode="numeric" maxLength={10} value={phone} onChange={(e) => setPhone(e.target.value.replace(/\D/g, "").slice(0, 10))} placeholder="9876543210" />
            </label>
          )}
          <p className="plan-safe">{choices?.upi ? `📲 ${tr("You pay by UPI straight to Paytoken ({vpa}). No extra fee.", { vpa: choices.upi.vpa })}` : `🔒 ${tr("Secure UPI / card payment by Cashfree, to Paytoken. A bill is made automatically.")}`}</p>
          <button type="button" className="btn-soft" onClick={() => { setOpen(false); setMsg(null); }}>{tr("Cancel")}</button>
        </div>
      )}
      {msg && <p role="status" className={msg.ok ? "okmsg" : "err"} style={{ margin: 0 }}>{msg.text}</p>}
      {bills?.length > 0 && (
        <details className="plan-history">
          <summary>{tr("Payment history")} ({bills.length})</summary>
          <ul>
            {bills.map((b) => (
              <li key={b.id}>
                <div><b>{rupees(b.amount)}</b> <small>{nice(b.paidOn)}{b.from && b.to ? ` · ${nice(b.from)} → ${nice(b.to)}` : ""}</small></div>
                {b.no && <button type="button" className="btn-soft" disabled={busy === b.id} onClick={() => bill(b)}>📄 {busy === b.id ? "…" : tr("Bill")}</button>}
              </li>
            ))}
          </ul>
        </details>
      )}
    </section>
  );
}
