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
export function PinInput({ value, onChange, label, autoFocus, disabled, onFull, id }) {
  const [nm] = useState(() => `pin-${Math.random().toString(36).slice(2, 7)}`);
  return (
    <input className="pin-input" type="text" inputMode="numeric" autoComplete="off" autoCorrect="off" spellCheck={false}
      name={nm} maxLength={4} value={value} disabled={disabled} autoFocus={autoFocus}
      id={id} aria-label={label} placeholder="• • • •"
      onChange={(e) => { const v = e.target.value.replace(/\D/g, "").slice(0, 4); onChange(v); if (v.length === 4 && onFull) onFull(v); }} />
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
  const [plan, setPlan] = useState(null);
  const [since, setSince] = useState(null); // when the wallet on this number was made // money back: { refundable, upi, cash, bonusLeft }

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
    checkTopup(returnTopup);
    try { const u = new URL(window.location.href); u.searchParams.delete("wallet"); window.history.replaceState(null, "", u.toString()); } catch {}
    return () => { stop = true; };
  }, [returnTopup]); // eslint-disable-line react-hooks/exhaustive-deps

  // After the payment page: ask up to 6 times (about 12 seconds). Not paid yet → say so, with "Check again" and "Back".
  const [pendingId, setPendingId] = useState("");
  const checkTopup = async (id) => {
    setPendingId(id); setStep("waiting"); setErr("");
    for (let n = 0; n < 6; n++) {
      const j = await call({ action: "status", topupId: id }).catch(() => ({}));
      if (j.status === "paid") { setDone({ balance: j.balance, amount: j.amount, bonus: j.bonus }); setStep("done"); setPendingId(""); const v = pass ? await call({ action: "view", pass }).catch(() => null) : null; if (v) setWallet(v); return; }
      if (j.status === "failed") { setStep("notpaid"); setErr(w.payFailed); return; }
      await new Promise((r) => setTimeout(r, 2000));
    }
    setStep("notpaid");
  };

  // While a "pay cash at the counter" request waits, check every 5 seconds; when the owner adds it, show ✅.
  useEffect(() => {
    if (!open || step !== "home" || !wallet?.counter || !pass) return;
    const before = wallet.balance, want = wallet.counter;
    const iv = setInterval(async () => {
      const v = await call({ action: "view", pass }).catch(() => null);
      if (!v) return;
      if (!v.counter) {
        if (v.balance > before) { setDone({ balance: v.balance, amount: want.amount, bonus: want.bonus }); setStep("done"); }
        setWallet(v);
      }
    }, 5000);
    return () => clearInterval(iv);
  }, [open, step, wallet?.counter?.id, pass]); // eslint-disable-line react-hooks/exhaustive-deps

  const run = async (fn) => { setBusy(true); setErr(""); try { await fn(); } catch (e) { setErr(e.message); if (e.code === "passExpired") forgetPass(); } setBusy(false); };

  const next = (e) => { e?.preventDefault(); if (!isMobile(phone)) return setErr(w.phoneBad); run(async () => {
    const j = await call({ action: "lookup", phone });
    try { localStorage.setItem("nk_phone", phone); } catch {}
    setPin(""); setPin2("");
    setSince(j.since || null);
    setStep(j.exists ? "pin" : "create");
    if (j.locked) setErr(w.locked);
  }); };
  const openWallet = (e, typed) => { e?.preventDefault?.(); const p = typed || pin; if (!/^\d{4}$/.test(p)) return setErr(w.pinBad); if (busy) return; run(async () => {
    let j;
    try { j = await call({ action: "open", phone, pin: p }); } catch (e2) { setPin(""); throw e2; }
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

  const askBack = () => run(async () => { setPlan(await call({ action: "refundinfo", pass })); setStep("refund"); });
  const askCounter = () => run(async () => { const j = await call({ action: "counterask", pass, amount }); setWallet(j); });
  const cancelCounter = () => run(async () => { const j = await call({ action: "countercancel", pass }); setWallet(j); });
  const sendBack = () => run(async () => { const j = await call({ action: "refundask", pass }); setWallet(j); setStep("home"); });
  const cancelBack = () => run(async () => { const j = await call({ action: "refundcancel", pass }); setWallet(j); });

  const bonus = bonusOf(amount, shop.wallet_bonus);
  const rq = wallet?.refund;
  const reqOpen = rq?.status === "requested";
  const cq = wallet?.counter; // waiting for the owner to receive cash
  const closedShop = !!(wallet?.closed || shop.wallet_closed || !shop.wallet_on);
  const close = () => { setOpen(false); setDone(null); if (step === "done") setStep(pass ? "home" : "phone"); };
  return (
    <>
      <button type="button" className="wallet-btn" onClick={() => { setOpen(true); start(); }}>👛 {shop.wallet_closed && !shop.wallet_on ? w.closedBtn : w.button}{shop.wallet_on && shop.wallet_bonus > 0 ? <small> · {w.bonusTag(shop.wallet_bonus)}</small> : null}</button>
      {open && (
        <Sheet title={`👛 ${w.title}`} onClose={close} busy={busy} closeLabel={t.close}>
          {step === "waiting" && <p className="wallet-wait">⏳ {w.checking}</p>}
          {step === "notpaid" && (
            <div className="wallet-form">
              <p className="wallet-help" role="status">⚠️ {err || w.notPaidYet}</p>
              <button type="button" className="btn-ok" onClick={() => checkTopup(pendingId)}>{w.checkAgain}</button>
              <button type="button" className="btn-soft" onClick={() => { setErr(""); start(); }}>{w.back}</button>
              <small className="muted">{w.notPaidHelp}</small>
            </div>
          )}

          {step === "done" && done && (
            <div className="wallet-done" role="status">
              <p style={{ fontSize: 40 }}>✅</p>
              <p><strong>{w.added(rs(done.amount + (done.bonus || 0)))}</strong>{done.bonus ? ` (${w.bonusIncl(rs(done.bonus))})` : ""}</p>
              {done.balance != null && <p className="wallet-bal">{w.balance}: <strong>{rs(done.balance)}</strong></p>}
              <p className="muted" style={{ fontSize: 14 }}>{w.useIt}</p>
              <button type="button" className="btn-ok" onClick={() => start()}>{w.back}</button>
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
              <p className="wallet-help" style={{ margin: 0 }}>🔐 {w.hasWallet(since ? new Date(since).toLocaleDateString("en-IN", { timeZone: "Asia/Kolkata", day: "numeric", month: "short" }) : "")}</p>
              <label>{w.enterPin}<PinInput value={pin} onChange={setPin} label={w.enterPin} autoFocus onFull={(v) => openWallet(null, v)} /></label>
              {err && <p className="err" role="alert">{err}</p>}
              <button type="submit" className="btn-ok" disabled={busy || pin.length !== 4}>{busy ? t.processing : w.open}</button>
              <button type="button" className="link-btn" onClick={() => setForgot((v) => !v)}>{w.forgot}</button>
              {forgot && <p className="wallet-help">ℹ️ {w.forgotHelp}</p>}
            </form>
          )}

          {step === "create" && closedShop && <p className="wallet-help">🔒 {w.closedNote}</p>}
          {step === "create" && !closedShop && (
            <form onSubmit={create} className="wallet-form">
              <p className="wallet-who">📱 {phone.slice(0, 2)}••••••{phone.slice(-2)} <button type="button" className="link-btn" onClick={() => { setStep("phone"); setErr(""); }}>{w.change}</button></p>
              <p style={{ margin: 0 }}><strong>{w.createTitle}</strong><br /><span className="muted" style={{ fontSize: 14 }}>{w.createHelp}</span></p>
              <label>{w.newPin}<PinInput value={pin} onChange={setPin} label={w.newPin} autoFocus onFull={() => setTimeout(() => document.getElementById("pt-pin2")?.focus(), 0)} /></label>
              <label>{w.confirmPin}<PinInput id="pt-pin2" value={pin2} onChange={setPin2} label={w.confirmPin} /></label>
              <label>{w.name}<input type="text" maxLength={40} value={name} onChange={(e) => setName(e.target.value)} placeholder={w.nameHint} /></label>
              {err && <p className="err" role="alert">{err}</p>}
              <button type="submit" className="btn-ok" disabled={busy || pin.length !== 4 || pin2.length !== 4}>{busy ? t.processing : w.create}</button>
              <small className="muted">{w.rules}</small>
            </form>
          )}

          {step === "refund" && plan && (
            <div className="wallet-form">
              <p style={{ margin: 0, fontWeight: 700, fontSize: 18 }}>💸 {w.backTitle}</p>
              {plan.refundable > 0 ? (
                <>
                  <div className="wallet-back">
                    <p>{w.backGet}: <b>{rs(plan.refundable)}</b></p>
                    {plan.upi > 0 && <p>📲 {w.backUpi(rs(plan.upi))}</p>}
                    {plan.cash > 0 && <p>💵 {w.backCash(rs(plan.cash))}</p>}
                    {plan.bonusLeft > 0 && <p className="muted">🎁 {w.backBonus(rs(plan.bonusLeft))}</p>}
                  </div>
                  <p className="muted" style={{ margin: 0, fontSize: 14 }}>{w.backAfter}</p>
                  {err && <p className="err" role="alert">{err}</p>}
                  <button type="button" className="btn-red" disabled={busy} onClick={sendBack}>{busy ? t.processing : w.backSend(rs(plan.refundable))}</button>
                </>
              ) : <p className="wallet-help">{w.backNothing}</p>}
              <button type="button" className="link-btn" onClick={() => { setStep("home"); setErr(""); }}>{w.back}</button>
            </div>
          )}

          {step === "home" && wallet && (
            <div className="wallet-form">
              <div className="wallet-card">
                <span>{wallet.name ? `${wallet.name} · ` : ""}📱 ••{wallet.last4}</span>
                <b>{rs(wallet.balance)}</b>
                <small>{w.balance}</small>
              </div>
              {reqOpen && (
                <div className="wallet-help" role="status">⏳ {w.backPending(rs(rq.amount))} <button type="button" className="link-btn" disabled={busy} onClick={cancelBack}>{w.backCancel}</button></div>
              )}
              {rq?.status === "done" && Date.now() - new Date(rq.decided_at || rq.created_at).getTime() < 7 * 86400000 && (
                <p className="wallet-help" role="status">✅ {w.backDone(rs(rq.upi_amount), rs(rq.cash_amount))}</p>
              )}
              {rq?.status === "rejected" && Date.now() - new Date(rq.decided_at || rq.created_at).getTime() < 7 * 86400000 && (
                <p className="wallet-help" role="status">❌ {w.backRefused}{rq.reason ? `: ${rq.reason}` : ""}</p>
              )}
              {closedShop && <p className="wallet-help" role="status">🔒 {w.closedNote}</p>}
              {!reqOpen && !closedShop && <>
              <p style={{ margin: "4px 0 0", fontWeight: 700 }}>{w.topupTitle}</p>
              <div className="wallet-chips" role="group" aria-label={w.topupTitle}>
                {CHIPS.map((c) => <button key={c} type="button" aria-pressed={amount === c} onClick={() => setAmount(c)}>{rs(c)}</button>)}
                <input type="number" inputMode="numeric" min={50} max={5000} value={amount || ""} placeholder={w.other}
                  onChange={(e) => setAmount(Math.max(0, Math.min(5000, Number(e.target.value.replace(/\D/g, "")) || 0)))} aria-label={w.other} />
              </div>
              {bonus > 0 && amount >= 50 && <p className="wallet-bonus">🎁 {w.youGet(rs(amount + bonus), rs(bonus))}</p>}
              {err && <p className="err" role="alert">{err}</p>}
              {cq ? (
                <div className="wallet-counter" role="status">
                  <p style={{ margin: 0, fontSize: 17 }}>💵 <b>{w.counterWait(rs(cq.amount))}</b></p>
                  <p style={{ margin: 0 }}>{w.counterShow(wallet.last4)}</p>
                  <p className="muted" style={{ margin: 0, fontSize: 13 }}>⏳ {w.counterAuto}</p>
                  <button type="button" className="link-btn" disabled={busy} onClick={cancelCounter}>{w.counterCancel}</button>
                </div>
              ) : (
                <div className="wallet-pay-ways">
                  <button type="button" className="btn-ok" style={{ minHeight: 50, fontSize: 16 }} disabled={busy || amount < 50 || !shop.wallet_upi} onClick={topup}>{busy ? t.processing : `📲 ${w.payBtn(rs(amount))}`}</button>
                  <button type="button" className="btn-soft" style={{ minHeight: 50, fontSize: 16 }} disabled={busy || amount < 10} onClick={askCounter}>💵 {w.counterBtn(rs(amount))}</button>
                  {!shop.wallet_upi && <small className="muted">{w.upiOff}</small>}
                </div>
              )}
              <p className="muted" style={{ fontSize: 13, margin: 0 }}>{w.howToPay}</p>
              </>}
              <div className="wallet-history">
                <p style={{ margin: 0, fontWeight: 700 }}>{w.history}</p>
                {wallet.history?.length ? (
                  <ul>{wallet.history.map((m, i) => (
                    <li key={i}><span>{w.kinds[m.kind] || m.kind}<small>{when(m.created_at)}</small></span><b className={m.amount < 0 ? "neg" : "pos"}>{m.amount > 0 ? "+" : "−"}{rs(Math.abs(m.amount))}</b></li>
                  ))}</ul>
                ) : <p className="muted" style={{ margin: "6px 0 0", fontSize: 14 }}>{w.noHistory}</p>}
              </div>
              {!reqOpen && wallet.balance > 0 && <button type="button" className="link-btn" disabled={busy} onClick={askBack}>💸 {w.backBtn}</button>}
              <button type="button" className="link-btn" onClick={forgetPass}>🔒 {w.lock}</button>
              <small className="muted">{w.rules}</small>
            </div>
          )}
        </Sheet>
      )}
    </>
  );
}
