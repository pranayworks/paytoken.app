"use client";
import { use, useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { useLang } from "@/lib/i18n";
import { COURT_T } from "@/lib/courtText";
import { rupees } from "@/lib/format";
import { preloadCashfree } from "@/lib/cashfreeCheckout";
import PaytokenLoader from "@/components/brand/PaytokenLoader";
import { payWay, runKey } from "@/lib/court";

// Food court / drive-in: ONE QR for many shops. The customer sees every shop, puts items from several shops in one
// cart, then places one order per shop. Each shop is paid separately (UPI to that shop's own account, or cash at its
// counter), so a shop's money never passes through anyone else.
const cartKey = (slug) => `pt_court_cart_${slug}`;
const phoneKey = "pt_court_phone";
const isMobile = (p) => /^[6-9]\d{9}$/.test(p);

export default function CourtPage({ params }) {
  const { slug } = use(params);
  const router = useRouter();
  const { lang, setLang } = useLang();
  const t = COURT_T[lang] || COURT_T.en;
  const [court, setCourt] = useState(null); // { court, shops }
  const [menus, setMenus] = useState({}); // shopId -> menu API answer
  const [bad, setBad] = useState(false);
  const [tab, setTab] = useState("all");
  const [q, setQ] = useState("");
  const [cart, setCart] = useState({}); // shopId -> { itemId: qty }
  const [open, setOpen] = useState(false);
  const [phone, setPhone] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [toast, setToast] = useState("");

  useEffect(() => {
    try { setCart(JSON.parse(localStorage.getItem(cartKey(slug)) || "{}") || {}); setPhone(localStorage.getItem(phoneKey) || ""); } catch { /* fresh */ }
  }, [slug]);
  useEffect(() => { try { localStorage.setItem(cartKey(slug), JSON.stringify(cart)); } catch { /* ignore */ } }, [slug, cart]);

  // The court, then every shop's own menu, side by side.
  useEffect(() => {
    let stop = false;
    (async () => {
      const r = await fetch(`/api/courts/${slug}`).catch(() => null);
      if (!r?.ok) { if (!stop) setBad(true); return; }
      const c = await r.json();
      if (stop) return;
      setCourt(c);
      await Promise.all(c.shops.map(async (s) => {
        const m = await fetch(`/api/shops/${s.id}/menu`).then((x) => (x.ok ? x.json() : null)).catch(() => null);
        if (!stop && m) setMenus((p) => ({ ...p, [s.id]: m }));
      }));
    })();
    return () => { stop = true; };
  }, [slug]);

  const shops = court?.shops || [];
  const itemOf = useCallback((shopId, itemId) => (menus[shopId]?.items || []).find((i) => i.id === itemId), [menus]);
  // Cart lines grouped by shop, only items still on that shop's menu.
  const groups = useMemo(() => shops.map((s) => {
    const lines = Object.entries(cart[s.id] || {}).map(([id, qty]) => ({ item: itemOf(s.id, id), qty })).filter((l) => l.item && l.qty > 0);
    const total = lines.reduce((a, l) => a + l.item.price * l.qty, 0);
    return { shop: s, menu: menus[s.id], way: payWay(menus[s.id]), lines, total };
  }).filter((g) => g.lines.length), [shops, cart, menus, itemOf]);
  const count = groups.reduce((a, g) => a + g.lines.reduce((b, l) => b + l.qty, 0), 0);
  const total = groups.reduce((a, g) => a + g.total, 0);
  const anyUpi = groups.some((g) => g.way === "upi" && g.menu?.shop?.payment_mode === "cashfree");

  useEffect(() => { if (count > 0 && groups.some((g) => g.menu?.shop?.payment_mode === "cashfree")) preloadCashfree(); }, [count > 0]); // eslint-disable-line react-hooks/exhaustive-deps

  const setQty = (shopId, itemId, qty) => setCart((c) => {
    const mine = { ...(c[shopId] || {}) };
    if (qty > 0) mine[itemId] = Math.min(qty, 20); else delete mine[itemId];
    const next = { ...c, [shopId]: mine };
    if (!Object.keys(mine).length) delete next[shopId];
    return next;
  });
  const add = (shopId, item) => {
    setQty(shopId, item.id, (cart[shopId]?.[item.id] || 0) + 1);
    setToast(`${item.name} ${t.added}`); setTimeout(() => setToast(""), 1400);
  };

  const place = async () => {
    setErr("");
    const ready = groups.filter((g) => g.way);
    if (!ready.length) return;
    if (anyUpi && !isMobile(phone)) { setErr(t.phoneBad); return; }
    try { if (isMobile(phone)) localStorage.setItem(phoneKey, phone); } catch { /* ignore */ }
    setBusy(true);
    const orders = [];
    for (const g of ready) {
      const body = {
        shopId: g.shop.id, court: slug, pay: g.way === "cash" ? "cash" : "upi",
        phone: g.way === "upi" && g.menu?.shop?.payment_mode === "cashfree" ? phone : undefined,
        rewardPhone: isMobile(phone) ? phone : undefined,
        lines: g.lines.map((l) => ({ itemId: l.item.id, qty: l.qty })),
      };
      const r = await fetch("/api/orders", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }).catch(() => null);
      const j = r ? await r.json().catch(() => ({})) : {};
      if (!r?.ok) { orders.push({ shopId: g.shop.id, shopName: g.shop.name, amount: g.total, error: j.error || "Network error" }); continue; }
      if (j.mode === "test") await fetch(`/api/orders/${j.orderId}/test-pay`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ code: j.code }) }).catch(() => {});
      orders.push({ shopId: g.shop.id, shopName: g.shop.name, orderId: j.orderId, code: j.code, amount: j.amount ?? g.total, mode: j.mode,
        sessionId: j.paymentSessionId || null, env: j.cashfreeEnv || null, redirectUrl: j.redirectUrl || null });
    }
    try { localStorage.setItem(runKey(slug), JSON.stringify({ at: Date.now(), orders })); } catch { /* ignore */ }
    // Items from shops that took the order leave the cart; a shop that refused keeps its items.
    const okShops = new Set(orders.filter((o) => o.orderId).map((o) => o.shopId));
    setCart((c) => Object.fromEntries(Object.entries(c).filter(([id]) => !okShops.has(id))));
    router.push(`/c/${slug}/pay`);
  };

  if (bad) return <main className="court"><div className="court-wrap"><p className="court-empty">{t.notFound}</p></div></main>;
  if (!court) return <PaytokenLoader label={t.loading} />;

  const needle = q.trim().toLowerCase();
  const list = shops.filter((s) => tab === "all" || tab === s.id);
  return (
    <main className="court">
      <div className="court-wrap">
        <header className="court-head">
          <div className="court-head-row">
            <div>
              <h1>{court.court.name}</h1>
              <p>{[court.court.area, t.shops(shops.length)].filter(Boolean).join(" · ")}</p>
            </div>
            <label className="court-lang"><span className="sr-only">Language</span>
              <select value={lang} onChange={(e) => setLang(e.target.value)} aria-label="Language">
                <option value="en">English</option><option value="te">తెలుగు</option><option value="hi">हिन्दी</option>
              </select>
            </label>
          </div>
          <p className="court-how">{t.how}</p>
        </header>

        <div className="court-sticky">
          <input type="search" className="court-search" placeholder={t.search} value={q} onChange={(e) => setQ(e.target.value)} aria-label={t.search} />
          <div className="court-tabs" role="tablist">
            <button type="button" role="tab" aria-selected={tab === "all"} className={tab === "all" ? "on" : ""} onClick={() => setTab("all")}>{t.all}</button>
            {shops.map((s) => <button key={s.id} type="button" role="tab" aria-selected={tab === s.id} className={tab === s.id ? "on" : ""} onClick={() => setTab(s.id)}>{s.name}</button>)}
          </div>
        </div>

        {list.map((s) => {
          const m = menus[s.id];
          const way = payWay(m);
          const items = (m?.items || []).filter((i) => !i.counter_only && (!needle || `${i.name} ${i.category}`.toLowerCase().includes(needle)));
          if (needle && m && !items.length) return null;
          const w = m?.shop?.wait;
          return (
            <section key={s.id} className={`court-shop${way ? "" : " is-closed"}`} aria-label={s.name}>
              <div className="court-shop-head">
                <div style={{ minWidth: 0 }}>
                  <h2>{s.name}</h2>
                  <span className="court-meta">
                    {!m ? "…" : !way ? (m.hours?.open === false ? t.closed : t.paused) : <>{t.open} · {w?.min ? t.wait(w.min) : t.noWait}</>}
                  </span>
                </div>
                {way && <span className={`court-pay ${way}`}>{way === "upi" ? t.upi : t.cash}</span>}
              </div>
              {m && items.length === 0 && <p className="court-empty">{t.empty}</p>}
              <ul className="court-items">
                {items.map((i) => {
                  const qty = cart[s.id]?.[i.id] || 0;
                  return (
                    <li key={i.id} className="court-item">
                      {i.photo_url ? <img src={i.photo_url} alt="" loading="lazy" /> : <span className="court-item-ph" aria-hidden="true">{(i.name || "?")[0]}</span>}
                      <span className="court-item-txt"><strong>{i.name}</strong><span>{rupees(i.price)}</span></span>
                      {!way ? null : qty > 0 ? (
                        <span className="court-qty">
                          <button type="button" aria-label={`One less ${i.name}`} onClick={() => setQty(s.id, i.id, qty - 1)}>−</button>
                          <b aria-live="polite">{qty}</b>
                          <button type="button" aria-label={`One more ${i.name}`} onClick={() => setQty(s.id, i.id, qty + 1)}>+</button>
                        </span>
                      ) : <button type="button" className="court-add" aria-label={`${t.add} ${i.name}`} onClick={() => add(s.id, i)}>+ {t.add}</button>}
                    </li>
                  );
                })}
              </ul>
            </section>
          );
        })}
        <div style={{ height: count ? 96 : 24 }} />
      </div>

      {toast && <div className="court-toast" role="status">{toast}</div>}
      {count > 0 && !open && (
        <div className="court-bar">
          <span><b>{t.cartBar(count, rupees(total))}</b><small>{t.from(groups.length)}</small></span>
          <button type="button" onClick={() => setOpen(true)}>{t.viewCart}</button>
        </div>
      )}

      {open && (
        <div className="sheet-backdrop" onClick={(e) => { if (e.target === e.currentTarget && !busy) setOpen(false); }}>
          <div className="sheet court-sheet" role="dialog" aria-modal="true" aria-label={t.cart}>
            <div className="court-sheet-head"><h2>{t.cart}</h2><button type="button" aria-label="Close" onClick={() => setOpen(false)} disabled={busy}>×</button></div>
            {groups.map((g) => (
              <div key={g.shop.id} className={`court-group${g.way ? "" : " is-closed"}`}>
                <div className="court-group-head"><strong>{g.shop.name}</strong>{g.way && <span className={`court-pay ${g.way}`}>{t.payBy}: {g.way === "upi" ? t.upi : t.cash}</span>}</div>
                {!g.way && <p className="court-note">{t.closedNote}</p>}
                {g.lines.map((l) => (
                  <div key={l.item.id} className="court-line">
                    <span>{l.item.name}</span>
                    <span className="court-qty small">
                      <button type="button" aria-label={`One less ${l.item.name}`} onClick={() => setQty(g.shop.id, l.item.id, l.qty - 1)} disabled={busy}>−</button>
                      <b>{l.qty}</b>
                      <button type="button" aria-label={`One more ${l.item.name}`} onClick={() => setQty(g.shop.id, l.item.id, l.qty + 1)} disabled={busy}>+</button>
                    </span>
                    <span className="court-amt">{rupees(l.item.price * l.qty)}</span>
                  </div>
                ))}
                <div className="court-line court-sub"><span>{t.sub}</span><span /><span className="court-amt">{rupees(g.total)}</span></div>
              </div>
            ))}
            {anyUpi && (
              <label className="court-phone">{t.phone}
                <input type="tel" inputMode="numeric" maxLength={10} value={phone} onChange={(e) => setPhone(e.target.value.replace(/\D/g, "").slice(0, 10))} placeholder="9876543210" />
              </label>
            )}
            {err && <p className="err" role="alert">{err}</p>}
            <button type="button" className="btn btn-primary court-place" disabled={busy || !groups.some((g) => g.way)} onClick={place}>
              {busy ? t.placing : `${t.place(groups.filter((g) => g.way).length)} · ${rupees(groups.filter((g) => g.way).reduce((a, g) => a + g.total, 0))}`}
            </button>
          </div>
        </div>
      )}
    </main>
  );
}
