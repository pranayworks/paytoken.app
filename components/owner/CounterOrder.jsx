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
  const [cat, setCat] = useState("All");
  const [cartOpen, setCartOpen] = useState(false);
  // Swiggy / Zomato order typed in by staff: already paid on the app, so it goes straight to the kitchen.
  const [platform, setPlatform] = useState(null); // "swiggy" | "zomato" | null
  const [ref, setRef] = useState("");
  const deliveryOn = shop.delivery_on !== false && "delivery_on" in shop;
  useEffect(() => {
    const p = new URLSearchParams(window.location.search).get("delivery");
    if (deliveryOn && (p === "swiggy" || p === "zomato")) setPlatform(p);
  }, [deliveryOn]);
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

  const reset = () => { clearInterval(poll.current); setPay(null); setCart({}); setPhone(""); setErr(""); setQ(""); setRef(""); };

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
        body: JSON.stringify({ lines, pay: how, ...(phone ? { phone } : {}), ...(how === "swiggy" || how === "zomato" ? { platformRef: ref } : {}) }),
      });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) {
        if (Array.isArray(j.soldOut) && j.soldOut.length) setCart((c) => { const n = { ...c }; for (const id of j.soldOut) delete n[id]; return n; });
        setErr(tr(j.error || "Something went wrong. Please try again."));
        return;
      }
      if (how === "cash" || how === "swiggy" || how === "zomato") setPay({ ...j, paid: true });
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
            <h2>{pay.mode === "cash" ? tr("Cash order placed") : pay.mode === "swiggy" ? `🛵 ${tr("Swiggy order added")}` : pay.mode === "zomato" ? `🍽️ ${tr("Zomato order added")}` : tr("Paid ₹{amount}", { amount: fmtINR(pay.amount) })}</h2>
            <p className="counter-token">{tr("Token")} <strong>{pay.token}</strong></p>
            <p className="muted">{tr("Tell the customer their token number. The order is on the kitchen screen.")}</p>
            <button type="button" className="btn-red counter-big" onClick={reset}>{tr("New order")}</button>
          </>
        ) : (
          <>
            <h2>{tr("Scan and pay ₹{amount}", { amount: fmtINR(pay.amount) })}</h2>
            <img src={pay.qr} alt={tr("Payment QR for ₹{amount}", { amount: fmtINR(pay.amount) })} className="counter-qr" width={300} height={300} />
            <p className="muted">{pay.payLink ? tr("Customer scans with the phone camera or Google Lens, then pays with any UPI app on the page that opens.") : tr("Any UPI app: GPay, PhonePe, Paytm, BHIM. The amount is already filled in.")}</p>
            <p className="counter-wait" role="status">⏳ {tr("Waiting for payment…")}</p>
            {pay.mode === "test" && <button type="button" className="btn-soft" onClick={testPaid}>{tr("Mark paid (test)")}</button>}
            <button type="button" className="btn-soft" onClick={() => { if (window.confirm(tr("Start a new order? If this customer still pays, their order goes to the kitchen."))) reset(); }}>{tr("New order")}</button>
          </>
        )}
      </section>
    );
  }

  const allCats = [...new Set((menu || []).map((m) => m.category || "Other"))];
  const tiles = shown.filter((m) => q.trim() || cat === "All" || (m.category || "Other") === cat);
  const lineRows = lines.map((l) => ({ ...l, item: byId.get(l.itemId) }));
  const kindLabel = platform === "swiggy" ? "Swiggy" : platform === "zomato" ? "Zomato" : tr("Customer here");

  const actions = platform ? (
    <>
      <input className="pos-input" value={ref} onChange={(e) => setRef(e.target.value.replace(/[^A-Za-z0-9#-]/g, "").slice(0, 30))} placeholder={platform === "swiggy" ? tr("Swiggy order number") : tr("Zomato order number")} aria-label={tr("App order number")} autoCapitalize="characters" />
      <button type="button" className={`pos-pay ${platform === "swiggy" ? "btn-swiggy" : "btn-zomato"}`} disabled={busy || !count || ref.trim().length < 3} onClick={() => start(platform)}>
        {busy ? tr("Please wait…") : platform === "swiggy" ? `🛵 ${tr("Add Swiggy order")}` : `🍽️ ${tr("Add Zomato order")}`}
      </button>
    </>
  ) : (
    <>
      <input className="pos-input" type="tel" inputMode="numeric" maxLength={10} placeholder={tr("Customer mobile (optional)")} value={phone} onChange={(e) => setPhone(e.target.value.replace(/\D/g, "").slice(0, 10))} aria-label={tr("Customer mobile (optional)")} />
      {confirmCash ? (
        <div className="pos-btns">
          <button type="button" className="pos-pay btn-ok" disabled={busy} onClick={() => start("cash")}>{tr("Yes, I took ₹{amount}", { amount: fmtINR(total) })}</button>
          <button type="button" className="btn-soft" onClick={() => setConfirmCash(false)}>{tr("Back")}</button>
        </div>
      ) : (
        <div className="pos-btns">
          <button type="button" className="pos-pay btn-red" disabled={busy || !count || (phone && phone.length !== 10)} onClick={() => start("qr")}>{busy ? tr("Please wait…") : `📲 ${tr("Show payment QR")}`}</button>
          <button type="button" className="pos-cash" disabled={busy || !count || (phone && phone.length !== 10)} onClick={() => setConfirmCash(true)}>💵 {tr("Cash")}</button>
        </div>
      )}
    </>
  );

  return (
    <section className="pos">
      <div className="pos-menu">
        {deliveryOn && (
          <div className="pos-seg" role="tablist" aria-label={tr("Order type")}>
            <button type="button" role="tab" aria-selected={!platform} className={!platform ? "on" : ""} onClick={() => setPlatform(null)}>🧑 {tr("Customer here")}</button>
            <button type="button" role="tab" aria-selected={platform === "swiggy"} className={platform === "swiggy" ? "on swiggy" : ""} onClick={() => setPlatform("swiggy")}>🛵 Swiggy</button>
            <button type="button" role="tab" aria-selected={platform === "zomato"} className={platform === "zomato" ? "on zomato" : ""} onClick={() => setPlatform("zomato")}>🍽️ Zomato</button>
          </div>
        )}
        <div className="pos-search">
          <input type="search" placeholder={tr("Search items")} value={q} onChange={(e) => setQ(e.target.value)} aria-label={tr("Search items")} />
        </div>
        {!q.trim() && allCats.length > 1 && (
          <div className="pos-cats" role="tablist" aria-label={tr("Categories")}>
            {["All", ...allCats].map((c) => (
              <button key={c} type="button" role="tab" aria-selected={cat === c} className={cat === c ? "on" : ""} onClick={() => setCat(c)}>{c === "All" ? tr("All") : tr(c)}</button>
            ))}
          </div>
        )}
        {err && <p className="err" role="alert">{err}</p>}
        {!menu && !err && <p className="muted">{tr("Loading…")}</p>}
        {menu && !tiles.length && <p className="muted">{tr("No items found.")}</p>}
        <div className="pos-tiles">
          {tiles.map((m) => {
            const n = cart[m.id] || 0;
            return (
              <button key={m.id} type="button" className={`pos-tile${n ? " on" : ""}`} onClick={() => add(m.id, 1)} aria-label={`${m.name} ₹${fmtINR(m.price)}${n ? `, ${n}` : ""}`}>
                {n > 0 && <span className="pos-tile-n">{n}</span>}
                <span className="pos-tile-name">{m.name}</span>
                <span className="pos-tile-price">₹{fmtINR(m.price)}</span>
              </button>
            );
          })}
        </div>
      </div>

      <aside className={`pos-cart${cartOpen ? " open" : ""}`} aria-label={tr("Order")}>
        <button type="button" className="pos-cart-peek" onClick={() => setCartOpen((v) => !v)} aria-expanded={cartOpen}>
          <span>{count ? tr("{n} items", { n: count }) : tr("No items yet")}</span>
          <strong>₹{fmtINR(total)}</strong>
          <em>{cartOpen ? "▾" : "▴"}</em>
        </button>
        <div className="pos-cart-body">
          <div className="pos-cart-head">
            <b>{tr("Order")}</b>
            <span className={`pos-kind ${platform || "here"}`}>{kindLabel}</span>
            {count > 0 && <button type="button" className="pos-clear" onClick={() => setCart({})}>{tr("Clear")}</button>}
          </div>
          {!count ? (
            <p className="pos-empty">{platform ? tr("Swiggy/Zomato order: tap the same items as on the app's tablet, type the app's order number, and add it. It goes to the kitchen with a token.") : tr("For customers who can't scan the menu QR. Tap the items, then show them the payment QR.")}</p>
          ) : (
            <ul className="pos-lines">
              {lineRows.map((l) => (
                <li key={l.itemId}>
                  <span className="pos-line-name">{l.item.name}<small>₹{fmtINR(l.item.price)}</small></span>
                  <span className="pos-step">
                    <button type="button" onClick={() => add(l.itemId, -1)} aria-label={tr("One less {name}", { name: l.item.name })}>−</button>
                    <b>{l.qty}</b>
                    <button type="button" onClick={() => add(l.itemId, 1)} aria-label={tr("One more {name}", { name: l.item.name })}>+</button>
                  </span>
                  <span className="pos-line-sum">₹{fmtINR(l.qty * l.item.price)}</span>
                </li>
              ))}
            </ul>
          )}
          <div className="pos-total"><span>{tr("Total")}</span><strong>₹{fmtINR(total)}</strong></div>
          {actions}
        </div>
      </aside>
    </section>
  );
}
