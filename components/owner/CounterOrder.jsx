"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { supabaseBrowser } from "@/lib/supabaseBrowser";
import { useTr } from "@/components/owner/OwnerShell";
const fmtINR = (n) => Number(n || 0).toLocaleString("en-IN");

// Staff take the order on their own phone for a customer who can't scan the menu QR (an elderly customer,
// a basic phone): tap the items, then show the payment QR (amount fixed) for the customer to scan with any
// UPI app, or take cash. The order goes to the kitchen like any other, with a token.
export default function CounterOrder({ shop }) {
  const tr = useTr();
  const [menu, setMenu] = useState(null);
  const [err, setErr] = useState("");
  const [q, setQ] = useState("");
  const [cart, setCart] = useState({});
  const [phone, setPhone] = useState("");
  const [busy, setBusy] = useState(false);
  const [pay, setPay] = useState(null); // { orderId, code, amount, qr, mode, token?, paid? }
  const [confirmCash, setConfirmCash] = useState(false);
  const poll = useRef(null);

  const loadMenu = useCallback(async () => {
    try {
      const r = await fetch(`/api/shops/${shop.id}/menu`, { cache: "no-store" });
      const j = r.ok ? await r.json() : null;
      if (!j) throw new Error();
      setMenu((j.items || []).filter((m) => m.price > 0));
    } catch { setErr(tr("Could not load the menu. Check the internet and try again.")); }
  }, [shop.id, tr]);
  useEffect(() => { loadMenu(); }, [loadMenu]);
  useEffect(() => () => clearInterval(poll.current), []);

  const byId = useMemo(() => new Map((menu || []).map((m) => [m.id, m])), [menu]);
  const lines = Object.entries(cart).filter(([id, n]) => n > 0 && byId.has(id)).map(([id, qty]) => ({ itemId: id, qty }));
  const total = lines.reduce((s, l) => s + l.qty * byId.get(l.itemId).price, 0);
  const count = lines.reduce((s, l) => s + l.qty, 0);
  const shown = (menu || []).filter((m) => !q.trim() || m.name.toLowerCase().includes(q.trim().toLowerCase()));
  const cats = [...new Set(shown.map((m) => m.category || "Other"))];
  const add = (id, d) => setCart((c) => ({ ...c, [id]: Math.max(0, Math.min(50, (c[id] || 0) + d)) }));

  const reset = () => { clearInterval(poll.current); setPay(null); setCart({}); setPhone(""); setErr(""); setQ(""); };

  const watch = (o) => {
    clearInterval(poll.current);
    let tries = 0;
    poll.current = setInterval(async () => {
      tries += 1;
      if (tries > 200) { clearInterval(poll.current); return; } // ~10 minutes
      try {
        const r = await fetch(`/api/orders/${o.orderId}?c=${encodeURIComponent(o.code)}`, { cache: "no-store" });
        const j = r.ok ? await r.json() : null;
        if (j && (j.status === "paid" || j.status === "handed_over") && j.token) {
          clearInterval(poll.current);
          setPay((p) => (p && p.orderId === o.orderId ? { ...p, paid: true, token: j.token } : p));
          try { navigator.vibrate?.([120, 60, 120]); } catch {}
        }
      } catch {}
    }, 3000);
  };

  const start = async (how) => {
    if (!lines.length || busy) return;
    setBusy(true); setErr(""); setConfirmCash(false);
    try {
      const { data } = await supabaseBrowser().auth.getSession();
      const r = await fetch(`/api/shops/${shop.id}/counter-order`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${data.session?.access_token || ""}` },
        body: JSON.stringify({ lines, pay: how, ...(phone ? { phone } : {}) }),
      });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) {
        if (Array.isArray(j.soldOut) && j.soldOut.length) setCart((c) => { const n = { ...c }; for (const id of j.soldOut) delete n[id]; return n; });
        setErr(tr(j.error || "Something went wrong. Please try again."));
        return;
      }
      if (how === "cash") setPay({ ...j, paid: true });
      else { setPay(j); watch(j); }
    } catch {
      setErr(tr("No internet. Please check and try again."));
    } finally { setBusy(false); }
  };

  const testPaid = async () => {
    if (!pay) return;
    await fetch(`/api/orders/${pay.orderId}/test-pay`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ code: pay.code }) }).catch(() => {});
  };

  // Payment screen: the QR big in the middle, then the token in big letters when the money arrives.
  if (pay) {
    return (
      <section className="counter-pay card" aria-live="polite">
        {pay.paid ? (
          <>
            <div className="counter-done">✅</div>
            <h2>{pay.mode === "cash" ? tr("Cash order placed") : tr("Paid ₹{amount}", { amount: fmtINR(pay.amount) })}</h2>
            <p className="counter-token">{tr("Token")} <strong>{pay.token}</strong></p>
            <p className="muted">{tr("Tell the customer their token number. The order is on the kitchen screen.")}</p>
            <button type="button" className="btn-red counter-big" onClick={reset}>{tr("New order")}</button>
          </>
        ) : (
          <>
            <h2>{tr("Scan and pay ₹{amount}", { amount: fmtINR(pay.amount) })}</h2>
            <img src={pay.qr} alt={tr("Payment QR for ₹{amount}", { amount: fmtINR(pay.amount) })} className="counter-qr" width={300} height={300} />
            <p className="muted">{tr("Any UPI app: GPay, PhonePe, Paytm, BHIM. The amount is already filled in.")}</p>
            <p className="counter-wait" role="status">⏳ {tr("Waiting for payment…")}</p>
            {pay.mode === "test" && <button type="button" className="btn-soft" onClick={testPaid}>{tr("Mark paid (test)")}</button>}
            <button type="button" className="btn-soft" onClick={() => { if (window.confirm(tr("Start a new order? If this customer still pays, their order goes to the kitchen."))) reset(); }}>{tr("New order")}</button>
          </>
        )}
      </section>
    );
  }

  return (
    <section className="counter">
      <p className="muted" style={{ margin: 0 }}>{tr("For customers who can't scan the menu QR. Tap the items, then show them the payment QR.")}</p>
      <input type="search" placeholder={tr("Search items")} value={q} onChange={(e) => setQ(e.target.value)} aria-label={tr("Search items")} />
      {err && <p className="err" role="alert">{err}</p>}
      {!menu && !err && <p className="muted">{tr("Loading…")}</p>}
      {menu && !shown.length && <p className="muted">{tr("No items found.")}</p>}
      {cats.map((c) => (
        <div key={c} className="counter-cat">
          <h3>{tr(c)}</h3>
          {shown.filter((m) => (m.category || "Other") === c).map((m) => {
            const n = cart[m.id] || 0;
            return (
              <div key={m.id} className={`counter-item${n ? " on" : ""}`}>
                <button type="button" className="counter-name" onClick={() => add(m.id, 1)}>
                  <span>{m.name}</span><small>₹{fmtINR(m.price)}</small>
                </button>
                {n > 0 && (
                  <span className="counter-step">
                    <button type="button" className="btn-soft" onClick={() => add(m.id, -1)} aria-label={tr("One less {name}", { name: m.name })}>−</button>
                    <b aria-label={tr("{n} in order", { n })}>{n}</b>
                    <button type="button" className="btn-soft" onClick={() => add(m.id, 1)} aria-label={tr("One more {name}", { name: m.name })}>+</button>
                  </span>
                )}
              </div>
            );
          })}
        </div>
      ))}
      {count > 0 && (
        <div className="counter-bar">
          <div className="counter-sum"><span>{tr("{n} items", { n: count })}</span><strong>₹{fmtINR(total)}</strong></div>
          <input type="tel" inputMode="numeric" maxLength={10} placeholder={tr("Customer mobile (optional)")} value={phone} onChange={(e) => setPhone(e.target.value.replace(/\D/g, "").slice(0, 10))} aria-label={tr("Customer mobile (optional)")} />
          {confirmCash ? (
            <div className="counter-actions">
              <button type="button" className="btn-ok counter-big" disabled={busy} onClick={() => start("cash")}>{tr("Yes, I took ₹{amount}", { amount: fmtINR(total) })}</button>
              <button type="button" className="btn-soft" onClick={() => setConfirmCash(false)}>{tr("Back")}</button>
            </div>
          ) : (
            <div className="counter-actions">
              <button type="button" className="btn-red counter-big" disabled={busy || (phone && phone.length !== 10)} onClick={() => start("qr")}>{busy ? tr("Please wait…") : tr("Show payment QR")}</button>
              <button type="button" className="btn-soft" disabled={busy || (phone && phone.length !== 10)} onClick={() => setConfirmCash(true)}>💵 {tr("Cash")}</button>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
