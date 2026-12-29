"use client";
import { useEffect, useState } from "react";
import { planState } from "@/lib/dates";
import { whatsappSalesLink } from "@/lib/site";
import { supabaseBrowser } from "@/lib/supabaseBrowser";
import { openCashfreeCheckout } from "@/lib/cashfreeCheckout";
import { rupees } from "@/lib/format";
import { useTr } from "@/components/owner/OwnerShell";

const isMobile = (p) => /^[6-9]\d{9}$/.test(p);
async function call(shopId, method, { body, query = "" } = {}) {
  const { data } = await supabaseBrowser().auth.getSession();
  const res = await fetch(`/api/shops/${shopId}/plan-pay${query}`, {
    method, headers: { Authorization: `Bearer ${data.session?.access_token || ""}`, ...(body ? { "Content-Type": "application/json" } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) { const e = new Error(json.error || "Something went wrong. Please try again."); e.code = json.code; throw e; }
  return json;
}
const fmt = (d) => (d ? new Date(`${d}T12:00:00+05:30`).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" }) : "");

// Tells the owner when their Paytoken plan is paused or about to run out, with "Pay now" (UPI, straight to Paytoken).
// Paying switches a paused shop back on by itself.
export default function PlanNotice({ shop, reload, page = "" }) {
  const tr = useTr();
  const raw = planState(shop.paid_until);
  // Owners hear about renewal only from 3 days before the end (the team sees "Renews soon" earlier).
  const daysLeft = shop.paid_until ? Math.round((new Date(`${shop.paid_until}T12:00:00+05:30`) - new Date(new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" }) + "T12:00:00+05:30")) / 86400000) : null;
  const state = raw === "due" && daysLeft !== null && daysLeft > 3 ? "active" : raw;
  const date = fmt(shop.paid_until);
  const wa = whatsappSalesLink(`Hi Paytoken, this is ${shop.name}. I'd like to renew my plan.`);
  const amount = Number(shop.plan_amount) || 0;
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState(null);
  const [askPhone, setAskPhone] = useState(false);
  const [phone, setPhone] = useState("");
  const [choices, setChoices] = useState(null); // { cycle, monthly, yearly, saving } from the server
  const [expanded, setExpanded] = useState(false); // "renews soon": a slim bar; the pay choices open on tap

  // Back from the payment page: ?planpay=<id>. Ask the server (it checks with Cashfree) a few times.
  useEffect(() => {
    const id = new URLSearchParams(window.location.search).get("planpay");
    if (!id) return;
    let stop = false;
    setMsg({ ok: true, text: tr("Checking your payment…") });
    (async () => {
      for (let i = 0; i < 6 && !stop; i++) {
        try {
          const r = await call(shop.id, "GET", { query: `?po=${encodeURIComponent(id)}` });
          if (r.status === "paid") {
            setMsg({ ok: true, text: tr("Payment received. Thank you! Your plan now runs until {date}.", { date: fmt(r.paidUntil) }) });
            window.history.replaceState(null, "", window.location.pathname);
            reload?.();
            return;
          }
        } catch {}
        await new Promise((r) => setTimeout(r, 3000));
      }
      if (!stop) setMsg({ ok: false, text: tr("We couldn't confirm the payment yet. If money was taken, it will show here within a few minutes.") });
    })();
    return () => { stop = true; };
  }, [shop.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const payable = amount > 0 && (raw === "due" || raw === "overdue" || !!shop.auto_paused_at);
  useEffect(() => {
    if (!payable) return;
    call(shop.id, "GET", { query: "?choices=1" }).then(setChoices).catch(() => {});
  }, [shop.id, payable]); // eslint-disable-line react-hooks/exhaustive-deps

  let text = "";
  if (shop.suspended && shop.auto_paused_at) text = tr("⏸️ Your Paytoken plan wasn't paid, so QR orders are paused. Pay now to switch them back on straight away.");
  else if (shop.suspended) text = tr("⏸️ Your Paytoken plan is paused, so customers can't order by QR right now. Contact us to continue.");
  else if (state === "overdue") text = tr("⚠️ Your Paytoken plan ended on {date}. Please renew to keep QR orders running.", { date });
  else if (state === "due" && shop.autopay_status === "ACTIVE") return msg ? <Box msg={msg} /> : null; // AutoPay will pay it
  else if (state === "due") text = tr("🔔 Your Paytoken plan renews on {date}.", { date });
  if (!text) return msg ? <Box msg={msg} /> : null;
  // "Pay now" for an unpaid plan (not for a shop the team paused by hand for another reason).
  const canPay = amount > 0 && (state === "due" || state === "overdue" || shop.auto_paused_at);

  const pay = async (cycle) => {
    if (askPhone && !isMobile(phone)) return setMsg({ ok: false, text: tr("Please enter your 10-digit mobile number.") });
    setBusy(cycle || true); setMsg(null);
    try {
      const r = await call(shop.id, "POST", { body: { ...(askPhone ? { phone } : {}), ...(cycle ? { cycle } : {}) } });
      await openCashfreeCheckout({ paymentSessionId: r.paymentSessionId, env: r.cashfreeEnv });
    } catch (e) {
      if (e.code === "phone") setAskPhone(true);
      setMsg({ ok: false, text: tr(e.message) });
      setBusy(false);
    }
  };

  const bad = shop.suspended || state === "overdue";
  // Renewal coming up (not late): one slim line on every page, so it never pushes the work down.
  if (!bad && !expanded && !msg) return (
    <div className="plan-slim no-print" role="status">
      <span>{text}</span>
      {canPay && <button type="button" className="btn btn-red plan-slim-btn" onClick={() => setExpanded(true)}>{tr("Renew now")}</button>}
    </div>
  );
  return (
    <div className="card no-print" role="status" style={{ marginBottom: 14, borderLeft: `6px solid ${bad ? "var(--red)" : "var(--tur)"}`, display: "grid", gap: 10 }}>
      <div style={{ display: "flex", gap: 12, alignItems: "center", justifyContent: "space-between", flexWrap: "wrap" }}>
        <strong>{text}</strong>
        <div className="row" style={{ gap: 8 }}>
          {canPay && !choices?.yearly && <button className="btn btn-red" onClick={() => pay(choices?.cycle)} disabled={!!busy}>{busy ? tr("Opening payment…") : tr("Pay {amount} now", { amount: rupees(choices?.[choices?.cycle] || amount) })}</button>}
          {wa && <a className="btn" href={wa} target="_blank" rel="noreferrer" style={{ background: "#25d366", color: "#08321a" }}>{tr("WhatsApp us")}</a>}
        </div>
      </div>
      {canPay && choices?.yearly && (
        <div className="plan-pick">
          {choices.monthly && (
            <button className="btn plan-pick-btn" onClick={() => pay("monthly")} disabled={!!busy}>
              <span>{busy === "monthly" ? tr("Opening payment…") : tr("Pay for 1 month")}</span>
              <strong>{rupees(choices.monthly)}</strong>
            </button>
          )}
          <button className="btn btn-red plan-pick-btn" onClick={() => pay("yearly")} disabled={!!busy}>
            <span>{busy === "yearly" ? tr("Opening payment…") : tr("Pay for 1 year")}</span>
            <strong>{rupees(choices.yearly)}</strong>
            {choices.saving > 0 && <em>{tr("Save {amount}", { amount: rupees(choices.saving) })}</em>}
          </button>
        </div>
      )}
      {askPhone && (
        <label style={{ fontSize: 14, fontWeight: 600, maxWidth: 280 }}>{tr("Your mobile number (for the UPI payment)")}
          <input type="tel" inputMode="numeric" maxLength={10} value={phone} onChange={(e) => setPhone(e.target.value.replace(/\D/g, "").slice(0, 10))} placeholder="9876543210" style={{ width: "100%", marginTop: 4 }} />
        </label>
      )}
      {msg && <p role="status" style={{ margin: 0, fontWeight: 600, color: msg.ok ? "var(--green, #15803d)" : "var(--red, #b91c1c)" }}>{msg.text}</p>}
    </div>
  );
}

function Box({ msg }) {
  return <div className="card no-print" role="status" style={{ marginBottom: 14, fontWeight: 600, color: msg.ok ? "var(--green, #15803d)" : "var(--red, #b91c1c)" }}>{msg.text}</div>;
}
