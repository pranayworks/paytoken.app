"use client";
import { useEffect, useState } from "react";
import { rupees } from "@/lib/format";
import { errorText } from "@/lib/i18n";
import { openCashfreeCheckout } from "@/lib/cashfreeCheckout";
import LiveClock from "@/components/customer/LiveClock";

// Pay the whole table bill from the table QR. The table turns "paid" only after the server has checked
// the payment with the gateway, so a screenshot or a fake "paid" message can't close a bill.
export default function PayBill({ orderId, code, bill, t, onChange, mineKey }) {
  // Split bill: the whole table, only what this phone ordered, or an equal share.
  const [share, setShare] = useState("full");
  const [people, setPeople] = useState(2);
  const [quote, setQuote] = useState(null); // amount for the chosen share
  const mine = () => { try { return JSON.parse(localStorage.getItem(mineKey) || "[]").map(({ id, code: c }) => ({ id, code: c })); } catch { return []; } };
  const splitBody = () => ({ share, people, mine: share === "mine" ? mine() : [] });
  useEffect(() => {
    if (share === "full") { setQuote(null); return; }
    let stop = false;
    fetch(`/api/orders/${orderId}/pay-bill`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ code, quote: true, ...splitBody() }) })
      .then(async (r) => { const j = await r.json().catch(() => ({})); if (stop) return; if (r.ok) { setQuote(j.amount); setErr(""); } else { setQuote(null); setErr(errorText(t, j)); } })
      .catch(() => {});
    return () => { stop = true; };
  }, [share, people, bill.due]); // eslint-disable-line react-hooks/exhaustive-deps
  const [phone, setPhone] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [testPay, setTestPay] = useState(null); // { paymentId, amount } in test mode
  const [mode, setMode] = useState("");
  useEffect(() => { try { setPhone(localStorage.getItem("nk_phone") || ""); } catch {} }, []);

  if (bill.status === "paid" || bill.status === "closed") {
    return (
      <div className="bill-paid" role="status">
        <div className="bill-paid-tick" aria-hidden="true">✓</div>
        <strong>{bill.paidOnlineDone ? t.billPaidOnline : t.billPaidCounter}</strong>
        {bill.billNo && <span>Bill No {bill.billNo} · {rupees(bill.amount)}</span>}
        <LiveClock />
        {bill.paidOnlineDone && <p className="muted" style={{ margin: 0, fontSize: 14 }}>{t.billPaidShow}</p>}
      </div>
    );
  }
  if (!bill.canPayOnline || !(bill.due > 0)) return null;
  if (bill.paying && !testPay) return <p className="bill-paying" role="status">⏳ {t.billPaying}</p>;

  const start = async (e) => {
    e.preventDefault();
    setBusy(true); setErr("");
    try {
      const r = await fetch(`/api/orders/${orderId}/pay-bill`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ code, phone, ...splitBody() }) });
      const json = await r.json().catch(() => ({}));
      if (!r.ok) { setErr(errorText(t, json)); setBusy(false); onChange?.(); return; }
      setMode(json.mode);
      if (json.mode === "test") { setTestPay(json); setBusy(false); return; }
      try { localStorage.setItem("nk_phone", phone); } catch {}
      if (json.mode === "cashfree") { await openCashfreeCheckout({ paymentSessionId: json.paymentSessionId, env: json.cashfreeEnv }); return; }
      if (json.redirectUrl) { window.location.href = json.redirectUrl; return; }
    } catch { setErr(t.err.failed); }
    setBusy(false);
  };
  const confirmTest = async () => {
    setBusy(true);
    await fetch(`/api/orders/${orderId}/pay-bill`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ code, testPay: testPay.paymentId }) }).catch(() => {});
    setBusy(false); setTestPay(null); onChange?.();
  };

  const needsPhone = bill.mode === "cashfree" || mode === "cashfree";
  return (
    <div className="pay-bill">
      {bill.paidOnline > 0 && <p style={{ margin: 0, fontWeight: 700 }}>{t.billLeft(rupees(bill.due))}</p>}
      {!testPay && (
        <fieldset className="split-choice" disabled={busy}>
          <legend>{t.splitHow}</legend>
          {[["full", t.splitFull], ["mine", t.splitMine], ["equal", t.splitEqual]].map(([k, label]) => (
            <label key={k} className={share === k ? "on" : ""}><input type="radio" name="share" value={k} checked={share === k} onChange={() => setShare(k)} /> {label}</label>
          ))}
          {share === "equal" && (
            <div className="split-people">
              <span>{t.splitPeople}</span>
              <button type="button" aria-label="−" onClick={() => setPeople((n) => Math.max(2, n - 1))}>−</button>
              <strong aria-live="polite">{people}</strong>
              <button type="button" aria-label="+" onClick={() => setPeople((n) => Math.min(30, n + 1))}>+</button>
            </div>
          )}
          <p className="muted" style={{ margin: 0, fontSize: 13 }}>{t.splitNote}</p>
        </fieldset>
      )}
      {testPay ? (
        <button type="button" className="btn btn-red" style={{ width: "100%" }} disabled={busy} onClick={confirmTest}>{t.testPayBill(rupees(testPay.amount))}</button>
      ) : (
        <form onSubmit={start} style={{ display: "grid", gap: 8 }}>
          {needsPhone && (
            <label style={{ display: "grid", gap: 4, fontSize: 14 }}>{t.billPhone}
              <input inputMode="numeric" autoComplete="tel" maxLength={10} value={phone} onChange={(e) => setPhone(e.target.value.replace(/\D/g, ""))} placeholder="98xxxxxxxx" required />
            </label>
          )}
          <button type="submit" className="btn btn-red" style={{ width: "100%" }} disabled={busy || (share !== "full" && !quote)}>💳 {share === "full" ? t.payBill(rupees(bill.due)) : quote ? t.splitPay(rupees(quote)) : "…"}</button>
        </form>
      )}
      <p className="muted" style={{ margin: 0, fontSize: 13 }}>{t.payBillNote}</p>
      {err && <p className="err" role="alert" style={{ margin: 0 }}>{err}</p>}
    </div>
  );
}
