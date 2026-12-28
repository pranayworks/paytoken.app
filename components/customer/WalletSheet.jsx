"use client";
import { useCallback, useEffect, useState } from "react";
import Sheet from "@/components/customer/Sheet";
import { openCashfreeCheckout } from "@/lib/cashfreeCheckout";

const isMobile = (p) => /^[6-9]\d{9}$/.test(p);
const CHIPS = [200, 500, 1000];
const rs = (n) => `₹${Number(n || 0).toLocaleString("en-IN")}`;
const bonusOf = (amt, pct) => Math.floor((amt * Math.max(0, Math.min(10, Number(pct) || 0))) / 100);
const passKey = (shopId) => `pt_wallet_${shopId}`;
const when = (iso) => new Date(iso).toLocaleString("en-IN", { timeZone: "Asia/Kolkata", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });

// A PIN box that doesn't make the browser offer "Save password?" (it isn't a password field), yet hides the digits.
export function PinInput({ value, onChange, label, autoFocus, disabled }) {
  const [nm] = useState(() => `pin-${Math.random().toString(36).slice(2, 7)}`);
  return (
    <input className="pin-input" type="text" inputMode="numeric" autoComplete="off" autoCorrect="off" spellCheck={false}
      name={nm} maxLength={4} value={value} disabled={disabled} autoFocus={autoFocus}
      aria-label={label} placeholder="• • • •" onChange={(e) => onChange(e.target.value.replace(/\D/g, "").slice(0, 4))} />
  );
}

// "👛 Wallet" on the customer menu, in steps:
//   1. mobile number → 2a. existing wallet: PIN   |  2b. new number: create a PIN (+ name)
//   3. the wallet: balance, recent activity, add money (UPI). Stays open on this phone for 20 minutes.
// The PIN is never saved on the phone. Paying for an order asks the PIN again.
export default function WalletButton({ shop, t, returnTopup = "" }) {
  const w = t.wl;
  const [open, setOpen] = useState(!!returnTopup);
  const [step, setStep] = useState("phone"); // phone | pin | create | home | done | waiting
  const [phone, setPhone] = useState("");
  const [pin, setPin] = useState("");
  const [pin2, setPin2] = useState("");
  const [name, setName] = useState("");
  const [wallet, setWallet] = useState(null); // { balance, name, history, bonus }
  const [pass, setPass] = useState("");
  const [amount, setAmount] = useState(500);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [forgot, setForgot] = useState(false);
  const [done, setDone] = useState(null);

  const call = useCallback(async (body) => {
    const r = await fetch(`/api/shops/${shop.id}/wallet`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) { const e = new Error(j.error || w.failed); e.code = j.code; throw e; }
    return j;
  }, [shop.id, w.failed]);

  const savePass = (p, ph) => { try { sessionStorage.setItem(passKey(shop.id), JSON.stringify({ p, ph, at: Date.now() })); } catch {} };
  const forgetPass = () => { try { sessionStorage.removeItem(passKey(shop.id)); } catch {} setPass(""); setWallet(null); setPin(""); setPin2(""); setStep("phone"); };

  // Opening the sheet: if the wallet is still open on this phone, go straight to it.
  const start = useCallback(async () => {
    setErr(""); setForgot(false);
    let saved = null;
    try { saved = JSON.parse(sessionStorage.getItem(passKey(shop.id)) || "null"); } catch {}
    try { const p = localStorage.getItem("nk_phone"); if (isMobile(p || "")) setPhone(p); } catch {}
    if (saved?.p && Date.now() - saved.at < 19 * 60000) {
      try { const j = await call({ action: "view", pass: saved.p }); setPass(saved.p); setPhone(saved.ph || ""); setWallet(j); setStep("home"); return; } catch { forgetPass(); }
    }
    setStep("phone");
  }, [call, shop.id]); // eslint-disable-line react-hooks/exhaustive-deps

  // Back from the payment page: check the top-up until the money is confirmed.
  useEffect(() => {
    if (!returnTopup) return;
    setStep("waiting");
    let n = 0, stop = false;
    const tick = async () => {
      if (stop) return;
      const j = await call({ action: "status", topupId: returnTopup }).catch(() => ({}));
      if (j.status === "paid") { setDone({ balance: j.balance, amount: j.amount, bonus: j.bonus }); setStep("done"); return; }
      if (j.status === "failed" || ++n > 20) { setErr(w.notConfirmed); setStep("phone"); return; }
      setTimeout(tick, 3000);
    };
    tick();
    try { const u = new URL(window.location.href); u.searchParams.delete("wallet"); window.history.replaceState(null, "", u.toString()); } catch {}
    return () => { stop = true; };
  }, [returnTopup]); // eslint-disable-line react-hooks/exhaustive-deps

  const run = async (fn) => { setBusy(true); setErr(""); try { await fn(); } catch (e) { setErr(e.message); if (e.code === "passExpired") forgetPass(); } setBusy(false); };

  const next = (e) => { e?.preventDefault(); if (!isMobile(phone)) return setErr(w.phoneBad); run(async () => {
    const j = await call({ action: "lookup", phone });
    try { localStorage.setItem("nk_phone", phone); } catch {}
    setPin(""); setPin2("");
    setStep(j.exists ? "pin" : "create");
    if (j.locked) setErr(w.locked);
  }); };
  const openWallet = (e) => { e?.preventDefault(); if (!/^\d{4}$/.test(pin)) return setErr(w.pinBad); run(async () => {
    const j = await call({ action: "open", phone, pin });
    setWallet(j); setPass(j.pass); savePass(j.pass, phone); setPin(""); setStep("home");
  }); };
  const create = (e) => { e?.preventDefault(); if (!/^\d{4}$/.test(pin)) return setErr(w.pinBad); if (pin !== pin2) return setErr(w.pinMismatch); run(async () => {
    const j = await call({ action: "create", phone, pin, name });
    setWallet(j); setPass(j.pass); savePass(j.pass, phone); setPin(""); setPin2(""); setStep("home");
  }); };
  const topup = () => run(async () => {
    const j = await call({ action: "topup", pass, phone, amount });
    if (j.mode === "test") {
      const p = await call({ action: "testpay", topupId: j.topupId });
      setDone({ balance: p.balance, amount: p.amount, bonus: p.bonus }); setStep("done");
      const v = await call({ action: "view", pass }).catch(() => null); if (v) setWallet(v);
      return;
    }
    await openCashfreeCheckout({ paymentSessionId: j.paymentSessionId, env: j.cashfreeEnv }); // comes back to the menu with ?wallet=…
  });

  const bonus = bonusOf(amount, shop.wallet_bonus);
  const close = () => { setOpen(false); setDone(null); if (step === "done") setStep(pass ? "home" : "phone"); };
  return (
    <>
      <button type="button" className="wallet-btn" onClick={() => { setOpen(true); start(); }}>👛 {w.button}{shop.wallet_bonus > 0 ? <small> · {w.bonusTag(shop.wallet_bonus)}</small> : null}</button>
      {open && (
        <Sheet title={`👛 ${w.title}`} onClose={close} busy={busy} closeLabel={t.close}>
          {step === "waiting" && <p className="wallet-wait">⏳ {w.checking}</p>}

          {step === "done" && done && (
            <div className="wallet-done" role="status">
              <p style={{ fontSize: 40 }}>✅</p>
              <p><strong>{w.added(rs(done.amount + (done.bonus || 0)))}</strong>{done.bonus ? ` (${w.bonusIncl(rs(done.bonus))})` : ""}</p>
              {done.balance != null && <p className="wallet-bal">{w.balance}: <strong>{rs(done.balance)}</strong></p>}
              <p className="muted" style={{ fontSize: 14 }}>{w.useIt}</p>
              <button type="button" className="btn-ok" onClick={() => setStep(pass ? "home" : "phone")}>{w.back}</button>
            </div>
          )}

          {step === "phone" && (
            <form onSubmit={next} className="wallet-form">
              <p className="muted" style={{ margin: 0, fontSize: 14 }}>{w.intro(shop.name)}</p>
              <label>{w.phone}<input type="tel" inputMode="numeric" autoComplete="tel-national" maxLength={10} value={phone} autoFocus
                onChange={(e) => setPhone(e.target.value.replace(/\D/g, "").slice(0, 10))} placeholder="9876543210" /></label>
              {err && <p className="err" role="alert">{err}</p>}
              <button type="submit" className="btn-ok" disabled={busy || phone.length !== 10}>{busy ? t.processing : w.next}</button>
            </form>
          )}

          {step === "pin" && (
            <form onSubmit={openWallet} className="wallet-form">
              <p className="wallet-who">📱 {phone.slice(0, 2)}••••••{phone.slice(-2)} <button type="button" className="link-btn" onClick={() => { setStep("phone"); setErr(""); }}>{w.change}</button></p>
              <label>{w.enterPin}<PinInput value={pin} onChange={setPin} label={w.enterPin} autoFocus disabled={busy} /></label>
              {err && <p className="err" role="alert">{err}</p>}
              <button type="submit" className="btn-ok" disabled={busy || pin.length !== 4}>{busy ? t.processing : w.open}</button>
              <button type="button" className="link-btn" onClick={() => setForgot((v) => !v)}>{w.forgot}</button>
              {forgot && <p className="wallet-help">ℹ️ {w.forgotHelp}</p>}
            </form>
          )}

          {step === "create" && (
            <form onSubmit={create} className="wallet-form">
              <p className="wallet-who">📱 {phone.slice(0, 2)}••••••{phone.slice(-2)} <button type="button" className="link-btn" onClick={() => { setStep("phone"); setErr(""); }}>{w.change}</button></p>
              <p style={{ margin: 0 }}><strong>{w.createTitle}</strong><br /><span className="muted" style={{ fontSize: 14 }}>{w.createHelp}</span></p>
              <label>{w.newPin}<PinInput value={pin} onChange={setPin} label={w.newPin} autoFocus disabled={busy} /></label>
              <label>{w.confirmPin}<PinInput value={pin2} onChange={setPin2} label={w.confirmPin} disabled={busy} /></label>
              <label>{w.name}<input type="text" maxLength={40} value={name} onChange={(e) => setName(e.target.value)} placeholder={w.nameHint} /></label>
              {err && <p className="err" role="alert">{err}</p>}
              <button type="submit" className="btn-ok" disabled={busy || pin.length !== 4 || pin2.length !== 4}>{busy ? t.processing : w.create}</button>
              <small className="muted">{w.rules}</small>
            </form>
          )}

          {step === "home" && wallet && (
            <div className="wallet-form">
              <div className="wallet-card">
                <span>{wallet.name ? `${wallet.name} · ` : ""}📱 ••{wallet.last4}</span>
                <b>{rs(wallet.balance)}</b>
                <small>{w.balance}</small>
              </div>
              <p style={{ margin: "4px 0 0", fontWeight: 700 }}>{w.topupTitle}</p>
              <div className="wallet-chips" role="group" aria-label={w.topupTitle}>
                {CHIPS.map((c) => <button key={c} type="button" aria-pressed={amount === c} onClick={() => setAmount(c)}>{rs(c)}</button>)}
                <input type="number" inputMode="numeric" min={50} max={5000} value={amount || ""} placeholder={w.other}
                  onChange={(e) => setAmount(Math.max(0, Math.min(5000, Number(e.target.value.replace(/\D/g, "")) || 0)))} aria-label={w.other} />
              </div>
              {bonus > 0 && amount >= 50 && <p className="wallet-bonus">🎁 {w.youGet(rs(amount + bonus), rs(bonus))}</p>}
              {err && <p className="err" role="alert">{err}</p>}
              <button type="button" className="btn-ok" style={{ minHeight: 50, fontSize: 17 }} disabled={busy || amount < 50} onClick={topup}>{busy ? t.processing : w.payBtn(rs(amount))}</button>
              <p className="muted" style={{ fontSize: 13, margin: 0 }}>{w.howToPay}</p>
              <div className="wallet-history">
                <p style={{ margin: 0, fontWeight: 700 }}>{w.history}</p>
                {wallet.history?.length ? (
                  <ul>{wallet.history.map((m, i) => (
                    <li key={i}><span>{w.kinds[m.kind] || m.kind}<small>{when(m.created_at)}</small></span><b className={m.amount < 0 ? "neg" : "pos"}>{m.amount > 0 ? "+" : "−"}{rs(Math.abs(m.amount))}</b></li>
                  ))}</ul>
                ) : <p className="muted" style={{ margin: "6px 0 0", fontSize: 14 }}>{w.noHistory}</p>}
              </div>
              <button type="button" className="link-btn" onClick={forgetPass}>🔒 {w.lock}</button>
              <small className="muted">{w.rules}</small>
            </div>
          )}
        </Sheet>
      )}
    </>
  );
}
