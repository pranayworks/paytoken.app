"use client";
import { useCallback, useEffect, useState } from "react";
import { supabaseBrowser } from "@/lib/supabaseBrowser";
import { useTr } from "@/components/owner/OwnerShell";

const rs = (n) => `₹${Number(n || 0).toLocaleString("en-IN")}`;
const when = (iso) => new Date(iso).toLocaleString("en-IN", { timeZone: "Asia/Kolkata", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });
const KIND = { topup: "📲 Top-up (UPI)", cash_topup: "💵 Cash top-up", spend: "🧾 Paid for order", refund: "↩️ Refund to wallet", payout: "💸 Money given back", bonus_void: "🎁 Bonus removed" };

export async function api(shopId, method, body, query = "") {
  const { data } = await supabaseBrowser().auth.getSession();
  const r = await fetch(`/api/shops/${shopId}/wallet/admin${query}`, { method, headers: { "Content-Type": "application/json", Authorization: `Bearer ${data.session?.access_token || ""}` }, ...(body ? { body: JSON.stringify(body) } : {}) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || "Could not save. Please try again.");
  return j;
}

// Cash at the counter → into the customer's wallet (owner or manager). A new wallet: the customer types their own PIN.
export function WalletCash({ shop, onDone, bonus = 0 }) {
  const tr = useTr();
  const [f, setF] = useState({ phone: "", amount: "", pin: "", name: "" });
  const [needPin, setNeedPin] = useState(false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const [err, setErr] = useState("");
  const amt = Number(f.amount) || 0;
  const extra = Math.floor((amt * bonus) / 100);
  const add = async (e) => {
    e.preventDefault();
    if (!window.confirm(tr("Did you receive {amt} in cash from the customer?", { amt: rs(amt) }))) return;
    setBusy(true); setErr(""); setMsg("");
    try {
      const j = await api(shop.id, "POST", { action: "cash", phone: f.phone, amount: amt, ...(needPin ? { pin: f.pin, name: f.name } : {}) });
      setMsg(tr("Added. Wallet ••{l} balance is now {bal}.", { l: j.last4, bal: rs(j.balance) }));
      setF({ phone: "", amount: "", pin: "", name: "" }); setNeedPin(false); onDone?.();
    } catch (e2) {
      if (/New wallet/.test(e2.message)) setNeedPin(true);
      setErr(tr(e2.message));
    }
    setBusy(false);
  };
  return (
    <form onSubmit={add} className="wallet-cash">
      <strong>💵 {tr("Add cash to a wallet")}</strong>
      <div className="wallet-cash-row">
        <input type="tel" inputMode="numeric" maxLength={10} placeholder={tr("Customer mobile")} value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value.replace(/\D/g, "").slice(0, 10) })} aria-label={tr("Customer mobile")} />
        <input type="number" inputMode="numeric" min={10} max={5000} placeholder="₹" value={f.amount} onChange={(e) => setF({ ...f, amount: e.target.value.replace(/\D/g, "").slice(0, 4) })} aria-label={tr("Amount")} />
      </div>
      {needPin && (
        <div className="wallet-cash-row">
          <input className="pin-input" type="text" inputMode="numeric" autoComplete="off" maxLength={4} placeholder={tr("Customer types a 4-digit PIN")} value={f.pin} onChange={(e) => setF({ ...f, pin: e.target.value.replace(/\D/g, "").slice(0, 4) })} aria-label={tr("Customer PIN")} />
          <input type="text" maxLength={40} placeholder={tr("Name (optional)")} value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} aria-label={tr("Name (optional)")} />
        </div>
      )}
      {extra > 0 && <small>🎁 {tr("Customer gets {total} ({b} bonus)", { total: rs(amt + extra), b: rs(extra) })}</small>}
      <button type="submit" className="btn-ok" disabled={busy || f.phone.length !== 10 || amt < 10}>{busy ? tr("Please wait…") : tr("Add {amt}", { amt: rs(amt) })}</button>
      {msg && <p className="ok-note" role="status" style={{ margin: 0 }}>✅ {msg}</p>}
      {err && <p className="err" role="alert" style={{ margin: 0 }}>{err}</p>}
    </form>
  );
}

// Customers who chose "Pay cash at the counter": take the cash, tap Cash received, it's in their wallet.
export function WalletCounterReqs({ shop, reqs, onDone }) {
  const tr = useTr();
  const [busy, setBusy] = useState("");
  const [msg, setMsg] = useState("");
  const [err, setErr] = useState("");
  if (!reqs?.length) return null;
  const act = async (r, decision) => {
    if (decision === "approve" && !window.confirm(tr("Did you receive {amt} in cash from the customer?", { amt: rs(r.amount) }))) return;
    setBusy(r.id); setErr(""); setMsg("");
    try {
      const j = await api(shop.id, "POST", { action: "counter", id: r.id, decision });
      if (decision === "approve") setMsg(tr("Added. Wallet ••{l} balance is now {bal}.", { l: r.last4, bal: rs(j.balance) }));
      onDone?.();
    } catch (e) { setErr(tr(e.message)); }
    setBusy("");
  };
  return (
    <div className="wallet-cash wallet-req">
      <strong>💵 {tr("Cash at counter for wallet")} ({reqs.length})</strong>
      {reqs.map((r) => (
        <div key={r.id} className="wallet-req-row">
          <p style={{ margin: 0 }}>📱 ••{r.last4}{r.name ? ` · ${r.name}` : ""} · <b>{rs(r.amount)}</b>{r.bonus ? ` (+${rs(r.bonus)} ${tr("bonus")})` : ""} · {when(r.created_at)}</p>
          <div className="row" style={{ gap: 8 }}>
            <button type="button" className="btn-ok" disabled={!!busy} onClick={() => act(r, "approve")}>{busy === r.id ? tr("Please wait…") : `✅ ${tr("Cash received")}`}</button>
            <button type="button" className="btn-soft" disabled={!!busy} onClick={() => act(r, "reject")}>{tr("Not received")}</button>
          </div>
        </div>
      ))}
      {msg && <p className="ok-note" role="status" style={{ margin: 0 }}>✅ {msg}</p>}
      {err && <p className="err" role="alert" style={{ margin: 0 }}>{err}</p>}
    </div>
  );
}

// Customers asking for their wallet money back: approve (UPI back to their UPI + cash now) or refuse.
export function WalletRefunds({ shop, refunds, onDone }) {
  const tr = useTr();
  const [busy, setBusy] = useState("");
  const [msg, setMsg] = useState("");
  const [err, setErr] = useState("");
  const open = (refunds || []).filter((r) => r.status === "requested");
  const recent = (refunds || []).filter((r) => r.status !== "requested").slice(0, 8);
  if (!open.length && !recent.length) return null;
  const approve = async (r, cashInstead = false) => {
    const ask = r.cash > 0 || cashInstead
      ? tr("Give back {amt}? {upi} goes to their UPI and you hand {cash} in cash NOW. Is the customer here?", { amt: rs(r.amount), upi: rs(cashInstead ? 0 : r.upi), cash: rs(cashInstead ? r.amount : r.cash) })
      : tr("Give back {amt} to the customer's UPI?", { amt: rs(r.amount) });
    if (!window.confirm(ask)) return;
    setBusy(r.id); setErr(""); setMsg("");
    try {
      const j = await api(shop.id, "POST", { action: "refund", id: r.id, decision: "approve", cashInstead });
      setMsg(j.cash > 0 ? tr("Done. {upi} sent to UPI. Hand {cash} cash to the customer now.", { upi: rs(j.upi), cash: rs(j.cash) }) : tr("Done. {upi} sent to the customer's UPI (3–5 working days).", { upi: rs(j.upi) }));
      onDone?.();
    } catch (e) { setErr(tr(e.message)); }
    setBusy("");
  };
  const refuse = async (r) => {
    const reason = window.prompt(tr("Why are you refusing? The customer will see this."), "");
    if (reason === null) return;
    setBusy(r.id); setErr(""); setMsg("");
    try { await api(shop.id, "POST", { action: "refund", id: r.id, decision: "reject", reason }); onDone?.(); } catch (e) { setErr(tr(e.message)); }
    setBusy("");
  };
  return (
    <div className={`wallet-cash${open.length ? " wallet-req" : ""}`}>
      <strong>💸 {tr("Money-back requests")}{open.length ? ` (${open.length})` : ""}</strong>
      {open.map((r) => (
        <div key={r.id} className="wallet-req-row">
          <p style={{ margin: 0 }}>📱 ••{r.last4}{r.name ? ` · ${r.name}` : ""} · <b>{rs(r.amount)}</b> · {when(r.created_at)}</p>
          <small>{r.upi > 0 ? `📲 ${tr("UPI")} ${rs(r.upi)}` : ""}{r.upi > 0 && r.cash > 0 ? " · " : ""}{r.cash > 0 ? `💵 ${tr("Cash")} ${rs(r.cash)}` : ""}{r.bonusLeft > 0 ? ` · 🎁 ${tr("bonus not refunded")} ${rs(r.bonusLeft)}` : ""}</small>
          <div className="row" style={{ gap: 8 }}>
            <button type="button" className="btn-ok" disabled={!!busy || r.amount <= 0} onClick={() => approve(r)}>{busy === r.id ? tr("Please wait…") : tr("Approve & give back")}</button>
            {r.upi > 0 && <button type="button" className="btn-soft" disabled={!!busy} onClick={() => approve(r, true)}>{tr("Give all in cash")}</button>}
            <button type="button" className="btn-soft" disabled={!!busy} onClick={() => refuse(r)}>{tr("Refuse")}</button>
          </div>
        </div>
      ))}
      {recent.length > 0 && (
        <details>
          <summary>{tr("Past requests")}</summary>
          <ul className="wallet-list">{recent.map((r) => <li key={r.id}><span>••{r.last4} · {when(r.created_at)} · {r.status === "done" ? tr("Given back") : r.status === "rejected" ? `${tr("Refused")}${r.reason ? `: ${r.reason}` : ""}` : tr("Cancelled by customer")}</span><b>{r.status === "done" ? rs(r.amount) : "—"}</b></li>)}</ul>
        </details>
      )}
      {msg && <p className="ok-note" role="status" style={{ margin: 0 }}>✅ {msg}</p>}
      {err && <p className="err" role="alert" style={{ margin: 0 }}>{err}</p>}
    </div>
  );
}

// Find a customer's wallet by mobile number: balance, history; reset a forgotten PIN with the customer at the counter.
export function WalletFind({ shop }) {
  const tr = useTr();
  const [phone, setPhone] = useState("");
  const [r, setR] = useState(null);
  const [pin, setPin] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [msg, setMsg] = useState("");
  const find = async (e) => {
    e?.preventDefault(); setBusy(true); setErr(""); setMsg(""); setPin("");
    try { setR(await api(shop.id, "POST", { action: "find", phone })); } catch (e2) { setErr(tr(e2.message)); setR(null); }
    setBusy(false);
  };
  const reset = async () => {
    if (!window.confirm(tr("Is the customer standing here, and did you check it's their number? Their new PIN will work right away."))) return;
    setBusy(true); setErr(""); setMsg("");
    try { await api(shop.id, "POST", { action: "resetpin", phone, pin }); setMsg(tr("PIN changed. The customer can open their wallet with the new PIN now.")); setPin(""); setR((x) => x && { ...x, locked: false }); } catch (e2) { setErr(tr(e2.message)); }
    setBusy(false);
  };
  return (
    <div className="wallet-cash">
      <form onSubmit={find} className="wallet-cash-row" style={{ alignItems: "center" }}>
        <strong style={{ flexBasis: "100%" }}>🔎 {tr("Find a wallet")}</strong>
        <input type="tel" inputMode="numeric" maxLength={10} placeholder={tr("Customer mobile")} value={phone} onChange={(e) => { setPhone(e.target.value.replace(/\D/g, "").slice(0, 10)); setR(null); }} aria-label={tr("Customer mobile")} />
        <button type="submit" className="btn-soft" disabled={busy || phone.length !== 10}>{tr("Find")}</button>
      </form>
      {r && !r.exists && <p className="muted" style={{ margin: 0 }}>{tr("No wallet on this number yet. Use “Add cash to a wallet” to make one.")}</p>}
      {r?.exists && (
        <>
          <p style={{ margin: 0 }}>📱 ••{r.last4}{r.name ? ` · ${r.name}` : ""} · <b>{rs(r.balance)}</b>{r.locked ? ` · 🔒 ${tr("Locked (wrong PINs)")}` : ""}</p>
          {r.history?.length > 0 && <ul className="wallet-list">{r.history.map((m, i) => <li key={i}><span>{tr(KIND[m.kind] || m.kind)} · {when(m.created_at)}</span><b className={m.amount < 0 ? "neg" : ""}>{m.amount > 0 ? "+" : "−"}{rs(Math.abs(m.amount))}</b></li>)}</ul>}
          <div className="wallet-cash-row" style={{ alignItems: "center" }}>
            <input className="pin-input" type="text" inputMode="numeric" autoComplete="off" maxLength={4} placeholder="• • • •" value={pin} onChange={(e) => setPin(e.target.value.replace(/\D/g, "").slice(0, 4))} aria-label={tr("New PIN (customer types)")} />
            <button type="button" className="btn-soft" disabled={busy || pin.length !== 4} onClick={reset}>🔑 {tr("Reset PIN")}</button>
          </div>
          <small className="muted">{tr("Forgot PIN? Hand your phone to the customer to type a new 4-digit PIN, then tap Reset PIN.")}</small>
        </>
      )}
      {msg && <p className="ok-note" role="status" style={{ margin: 0 }}>✅ {msg}</p>}
      {err && <p className="err" role="alert" style={{ margin: 0 }}>{err}</p>}
    </div>
  );
}

// Settings → Prepaid wallet: on/off, bonus %, money held, cash top-up, every wallet and recent moves.
export default function WalletSettings({ shop }) {
  const tr = useTr();
  const [d, setD] = useState(null);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const load = useCallback(() => api(shop.id, "GET").then(setD).catch((e) => setErr(e.message)), [shop.id]);
  useEffect(() => { load(); }, [load]);
  const save = async (patch, ask) => {
    if (ask && !window.confirm(ask)) return;
    setBusy(true); setErr("");
    try { await api(shop.id, "POST", { action: "settings", ...patch }); await load(); } catch (e) { setErr(tr(e.message)); }
    setBusy(false);
  };
  if (!d) return <section className="card" id="wallet"><h3 style={{ margin: 0 }}>👛 {tr("Prepaid wallet")}</h3>{err ? <p className="err">{tr(err)}</p> : <p className="muted">{tr("Loading…")}</p>}</section>;
  return (
    <section className="card wallet-admin" id="wallet" aria-labelledby="wallet-h">
      <div className="row" style={{ justifyContent: "space-between", alignItems: "center", gap: 10 }}>
        <h3 id="wallet-h" style={{ margin: 0 }}>👛 {tr("Prepaid wallet")}</h3>
        {d.canEdit && (
          <button type="button" className={d.on ? "btn-soft" : "btn-ok"} disabled={busy}
            onClick={() => save({ on: !d.on }, d.on ? tr("Turn the wallet off? Customers keep their balance and can use it when you turn it back on.") : null)}>
            {d.on ? tr("Turn off") : tr("Turn on")}
          </button>
        )}
      </div>
      <p className="muted" style={{ margin: 0, fontSize: 14 }}>{tr("Customers keep money with your shop and pay in one tap (mobile + 4-digit PIN). Money comes to your own account first, so you get it upfront. Balance works only at this shop and can't be taken out as cash.")}</p>
      {d.on && !d.onlineTopup && <p className="pay-check" style={{ margin: 0 }}>⚠️ {tr("Online top-up is off:")} {tr(d.onlineWhy)} {tr("Cash top-up at the counter still works.")}</p>}
      <div className="wallet-stats">
        <div><b>{d.totals.wallets}</b><span>{tr("Customers with a wallet")}</span></div>
        <div><b>{rs(d.totals.balance)}</b><span>{tr("Money held for customers")}</span></div>
      </div>
      {d.canEdit && (
        <label className="row" style={{ gap: 8, alignItems: "center", fontWeight: 600 }}>
          🎁 {tr("Bonus on top-up")}
          <select value={d.bonus} disabled={busy} onChange={(e) => save({ bonus: Number(e.target.value) })} aria-label={tr("Bonus on top-up")}>
            {[0, 2, 3, 5, 7, 10].map((n) => <option key={n} value={n}>{n === 0 ? tr("No bonus") : `${n}%`}</option>)}
          </select>
          <small className="muted">{tr("e.g. 5%: customer pays ₹500, gets ₹525")}</small>
        </label>
      )}
      <WalletCounterReqs shop={shop} reqs={d.counter} onDone={load} />
      <WalletRefunds shop={shop} refunds={d.refunds} onDone={load} />
      {d.on && <WalletCash shop={shop} bonus={d.bonus} onDone={load} />}
      {d.totals.wallets > 0 && <WalletFind shop={shop} />}
      {err && <p className="err" role="alert">{err}</p>}
      {d.canEdit && d.totals.balance > 0 && (
        <details>
          <summary>{tr("Closing the wallet or leaving Paytoken?")}</summary>
          <p className="muted" style={{ fontSize: 14 }}>{tr("This turns the wallet off and gives every customer their money back: UPI top-ups go back to their UPI now; cash top-ups appear in Money-back requests for you to hand back at the counter. The bonus you gave is not refunded.")}</p>
          <button type="button" className="btn-red" disabled={busy} onClick={async () => {
            if (!window.confirm(tr("Give every customer their wallet money back now? This can't be undone."))) return;
            setBusy(true); setErr("");
            try { const r = await api(shop.id, "POST", { action: "refundAll" }); window.alert(tr("UPI: {u} back to {n} customer(s). Cash: {c} for {m} customer(s) to collect at the counter.", { u: rs(r.upiAmount), n: r.upiWallets, c: rs(r.cashAmount), m: r.cashWallets })); await load(); } catch (e) { setErr(tr(e.message)); }
            setBusy(false);
          }}>💸 {tr("Give everyone their money back")}</button>
        </details>
      )}
      {d.wallets.length > 0 && (
        <details>
          <summary>{tr("All wallets")} ({d.wallets.length})</summary>
          <ul className="wallet-list">{d.wallets.map((w) => <li key={w.key}><span>📱 ••{w.last4}{w.name ? ` · ${w.name}` : ""}</span><b>{rs(w.balance)}</b></li>)}</ul>
        </details>
      )}
      {d.moves.length > 0 && (
        <details>
          <summary>{tr("Recent wallet activity")}</summary>
          <ul className="wallet-list">{d.moves.map((m, i) => <li key={i}><span>{tr(KIND[m.kind] || m.kind)} · ••{m.last4} · {when(m.created_at)}{m.by_name ? ` · ${m.by_name}` : ""}</span><b className={m.amount < 0 ? "neg" : ""}>{m.amount > 0 ? "+" : "−"}{rs(Math.abs(m.amount))}</b></li>)}</ul>
        </details>
      )}
    </section>
  );
}

// Live orders, at the TOP (owner/manager): only customers waiting right now (cash to take for the wallet,
// money-back requests). Shows nothing when nobody waits. On a phone the Tools box is closed and at the
// bottom, so waiting customers must never sit only in there.
export function WalletWaiting({ shop }) {
  const [d, setD] = useState(null);
  const load = useCallback(() => api(shop.id, "GET").then(setD).catch(() => {}), [shop.id]);
  useEffect(() => { load(); const iv = setInterval(load, 15000); return () => clearInterval(iv); }, [load]);
  if (!d || (!(d.counter || []).length && !(d.refunds || []).length)) return null;
  return (
    <div className="card wallet-kot wallet-waiting">
      <WalletCounterReqs shop={shop} reqs={d.counter} onDone={load} />
      <WalletRefunds shop={shop} refunds={d.refunds} onDone={load} />
    </div>
  );
}

// Live orders (owner/manager): wallet tools in one place (waiting customers are also shown on top).
export function WalletCounter({ shop }) {
  const [d, setD] = useState(null);
  const load = useCallback(() => api(shop.id, "GET").then(setD).catch(() => {}), [shop.id]);
  useEffect(() => { load(); const iv = setInterval(load, 15000); return () => clearInterval(iv); }, [load]); // new cash requests show up by themselves
  return (
    <>
      {/* Waiting customers (cash for the wallet, money back) show at the top of Live orders: WalletWaiting. */}
      <WalletCash shop={shop} bonus={shop.wallet_bonus || 0} onDone={load} />
      <div style={{ height: 10 }} />
      <WalletFind shop={shop} />
    </>
  );
}
