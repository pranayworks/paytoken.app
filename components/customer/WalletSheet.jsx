"use client";
import { useEffect, useState } from "react";
import Sheet from "@/components/customer/Sheet";
import { openCashfreeCheckout } from "@/lib/cashfreeCheckout";

const isMobile = (p) => /^[6-9]\d{9}$/.test(p);
const CHIPS = [200, 500, 1000];
const rs = (n) => `₹${Number(n || 0).toLocaleString("en-IN")}`;
const bonusOf = (amt, pct) => Math.floor((amt * Math.max(0, Math.min(10, Number(pct) || 0))) / 100);

// "👛 Wallet" on the customer menu: check the balance and top up (this shop only).
// The PIN is never saved on the phone; only the mobile number is remembered.
export default function WalletButton({ shop, t, returnTopup = "" }) {
  const w = t.wl;
  const [open, setOpen] = useState(!!returnTopup);
  const [phone, setPhone] = useState("");
  const [pin, setPin] = useState("");
  const [pin2, setPin2] = useState("");
  const [info, setInfo] = useState(null); // { exists, balance, name }
  const [amount, setAmount] = useState(500);
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [done, setDone] = useState(null); // { balance, amount, bonus } after a top-up
  const [waiting, setWaiting] = useState(!!returnTopup);

  useEffect(() => { try { const p = localStorage.getItem("nk_phone"); if (isMobile(p || "")) setPhone(p); } catch {} }, []);

  // Back from the payment page: check the top-up until the money is confirmed.
  useEffect(() => {
    if (!returnTopup) return;
    let n = 0, stop = false;
    const tick = async () => {
      if (stop) return;
      const r = await fetch(`/api/shops/${shop.id}/wallet`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "status", topupId: returnTopup }) }).catch(() => null);
      const j = r ? await r.json().catch(() => ({})) : {};
      if (j.status === "paid") { setDone({ balance: j.balance, amount: j.amount, bonus: j.bonus }); setWaiting(false); return; }
      if (j.status === "failed" || ++n > 20) { setWaiting(false); if (j.status !== "paid") setErr(w.notConfirmed); return; }
      setTimeout(tick, 3000);
    };
    tick();
    return () => { stop = true; };
  }, [returnTopup]); // eslint-disable-line react-hooks/exhaustive-deps

  const call = async (body) => {
    const r = await fetch(`/api/shops/${shop.id}/wallet`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(j.error || w.failed);
    return j;
  };

  const check = async (e) => {
    e?.preventDefault();
    if (!isMobile(phone)) return setErr(w.phoneBad);
    if (!/^\d{4}$/.test(pin)) return setErr(w.pinBad);
    setBusy(true); setErr("");
    try {
      const j = await call({ action: "balance", phone, pin });
      setInfo(j);
      try { localStorage.setItem("nk_phone", phone); } catch {}
    } catch (e2) { setErr(e2.message); }
    setBusy(false);
  };

  const topup = async () => {
    if (!info?.exists && pin !== pin2) return setErr(w.pinMismatch);
    setBusy(true); setErr("");
    try {
      const j = await call({ action: "topup", phone, pin, amount, name: info?.exists ? undefined : name });
      if (j.mode === "test") {
        const p = await call({ action: "testpay", topupId: j.topupId });
        setDone({ balance: p.balance, amount: p.amount, bonus: p.bonus });
        setInfo((x) => ({ ...(x || {}), exists: true, balance: p.balance }));
      } else {
        await openCashfreeCheckout({ paymentSessionId: j.paymentSessionId, env: j.cashfreeEnv });
        return; // the payment page comes back to the menu with ?wallet=… and this sheet confirms it
      }
    } catch (e2) { setErr(e2.message); }
    setBusy(false);
  };

  const bonus = bonusOf(amount, shop.wallet_bonus);
  return (
    <>
      <button type="button" className="wallet-btn" onClick={() => setOpen(true)}>👛 {w.button}{shop.wallet_bonus > 0 ? <small> · {w.bonusTag(shop.wallet_bonus)}</small> : null}</button>
      {open && (
        <Sheet title={`👛 ${w.title}`} onClose={() => { setOpen(false); setDone(null); }} busy={busy} closeLabel={t.close}>
          {waiting ? <p className="wallet-wait">⏳ {w.checking}</p> : done ? (
            <div className="wallet-done" role="status">
              <p style={{ fontSize: 40, margin: 0 }}>✅</p>
              <p><strong>{w.added(rs(done.amount + (done.bonus || 0)))}</strong>{done.bonus ? ` (${w.bonusIncl(rs(done.bonus))})` : ""}</p>
              {done.balance != null && <p className="wallet-bal">{w.balance}: <strong>{rs(done.balance)}</strong></p>}
              <p className="muted" style={{ fontSize: 14 }}>{w.useIt}</p>
            </div>
          ) : !info ? (
            <form onSubmit={check} className="wallet-form">
              <p className="muted" style={{ margin: 0, fontSize: 14 }}>{w.intro(shop.name)}</p>
              <label>{w.phone}<input type="tel" inputMode="numeric" autoComplete="tel-national" maxLength={10} value={phone} onChange={(e) => setPhone(e.target.value.replace(/\D/g, "").slice(0, 10))} placeholder="9876543210" /></label>
              <label>{w.pin}<input type="password" inputMode="numeric" autoComplete="off" maxLength={4} value={pin} onChange={(e) => setPin(e.target.value.replace(/\D/g, "").slice(0, 4))} placeholder="••••" /></label>
              <small className="muted">{w.pinHelp}</small>
              {err && <p className="err" role="alert">{err}</p>}
              <button type="submit" className="btn-ok" disabled={busy}>{busy ? t.processing : w.open}</button>
            </form>
          ) : (
            <div className="wallet-form">
              {info.exists ? <p className="wallet-bal">{w.balance}: <strong>{rs(info.balance)}</strong></p> : (
                <>
                  <p style={{ margin: 0 }}><strong>{w.newTitle}</strong> {w.newHelp}</p>
                  <label>{w.confirmPin}<input type="password" inputMode="numeric" autoComplete="off" maxLength={4} value={pin2} onChange={(e) => setPin2(e.target.value.replace(/\D/g, "").slice(0, 4))} placeholder="••••" /></label>
                  <label>{w.name}<input type="text" maxLength={40} value={name} onChange={(e) => setName(e.target.value)} placeholder={w.nameHint} /></label>
                </>
              )}
              <p style={{ margin: "6px 0 0", fontWeight: 700 }}>{w.topupTitle}</p>
              <div className="wallet-chips" role="group" aria-label={w.topupTitle}>
                {CHIPS.map((c) => <button key={c} type="button" aria-pressed={amount === c} onClick={() => setAmount(c)}>{rs(c)}</button>)}
                <input type="number" inputMode="numeric" min={50} max={5000} value={amount} onChange={(e) => setAmount(Math.max(0, Math.min(5000, Number(e.target.value.replace(/\D/g, "")) || 0)))} aria-label={w.other} />
              </div>
              {bonus > 0 && amount >= 50 && <p className="wallet-bonus">🎁 {w.youGet(rs(amount + bonus), rs(bonus))}</p>}
              {err && <p className="err" role="alert">{err}</p>}
              <button type="button" className="btn-ok" style={{ minHeight: 50, fontSize: 17 }} disabled={busy || amount < 50} onClick={topup}>{busy ? t.processing : w.payBtn(rs(amount))}</button>
              <small className="muted">{w.rules}</small>
            </div>
          )}
        </Sheet>
      )}
    </>
  );
}
