"use client";
import HelpButton from "@/components/HelpButton";
import { msgText } from "@/lib/shopMsgs";
import { cleanRequests, REQUEST_ICONS } from "@/lib/requests";
import { PoweredBy, ByPaytoken } from "@/components/brand/Logo";
import { use, useEffect, useRef, useState, Suspense } from "react";
import { useSearchParams } from "next/navigation";
import Link from "next/link";
import { rupees } from "@/lib/format";
import { useLang } from "@/lib/i18n";
import LangToggle from "@/components/customer/LangToggle";
import LiveClock from "@/components/customer/LiveClock";
import Feedback from "@/components/customer/Feedback";
import PayBill from "@/components/customer/PayBill";
import { slotLabel } from "@/lib/schedule";
import PaytokenLoader from "@/components/brand/PaytokenLoader";
import ReadyAlert from "@/components/customer/ReadyAlert";
import CancelOrder from "@/components/customer/CancelOrder";
import AddToHome from "@/components/customer/AddToHome";
import Confetti from "@/components/customer/Confetti";
import dynamic from "next/dynamic";
const GameShell = dynamic(() => import("@/components/games/GameShell"), { ssr: false });
import { useShopTheme } from "@/components/customer/useShopTheme";

// Buzz and chime once when the order becomes ready.
function announceReady() {
  try { navigator.vibrate?.([300, 150, 300, 150, 600]); } catch {}
  try {
    const ctx = new AudioContext();
    [0, 0.25, 0.5].forEach((at, i) => {
      const osc = ctx.createOscillator();
      osc.frequency.value = [660, 880, 990][i];
      osc.connect(ctx.destination);
      osc.start(ctx.currentTime + at);
      osc.stop(ctx.currentTime + at + 0.18);
    });
  } catch {}
}

function TokenView({ orderId }) {
  const search = useSearchParams();
  const code = search.get("c");
  const billReturn = search.get("bill") === "1"; // back from the payment page
  const [reloadKey, setReloadKey] = useState(0);
  const { lang, setLang, t, noteLabel, tr } = useLang();
  const [o, setO] = useState(null);
  const [error, setError] = useState(false);
  const wasReady = useRef(null);
  useShopTheme(!!o, o?.dark !== false); // same look as the shop's menu
  const [gameOpen, setGameOpen] = useState(false);
  const [burst, setBurst] = useState(0); // fun token screen: confetti when paid and when ready (once each)
  useEffect(() => {
    if (!o?.fun || !o.token) return;
    const moment = o.status === "paid" && o.ready ? "ready" : o.status === "paid" ? "paid" : "";
    if (!moment) return;
    const key = `pt_fun_${orderId}_${moment}`;
    try { if (sessionStorage.getItem(key)) return; sessionStorage.setItem(key, "1"); } catch {}
    setBurst((b) => b + 1);
  }, [o?.fun, o?.token, o?.status, o?.ready, orderId]);

  useEffect(() => {
    if (!code) return setError(true);
    let stop = false;
    let timer;
    let tries = 0;
    // Polling is gentle on the server: it slows down the longer the customer waits,
    // pauses while the phone screen is off or the tab is hidden, and stops once collected.
    const load = async () => {
      // Screen off or another app open: keep checking slowly only if alerts are allowed (to ring the phone);
      // otherwise pause and resume when the customer comes back.
      const canRing = typeof Notification !== "undefined" && Notification.permission === "granted";
      if (document.hidden && !canRing) { timer = null; return; }
      let r;
      try { r = await fetch(`/api/orders/${orderId}?c=${encodeURIComponent(code)}`, { cache: "no-store" }); }
      catch { if (!stop) timer = setTimeout(load, 10000); return; } // network blip: try again later
      if (stop) return;
      if (r.status === 404) return setError(true);
      if (!r.ok) { timer = setTimeout(load, 10000); return; } // server busy: back off
      const data = await r.json();
      setO(data);
      tries++;
      if (data.status === "awaiting_payment" && data.payCheck?.state === "failed") timer = null; // the bank said no: stop and show it
      else if (data.status === "awaiting_payment" && tries < 90) timer = setTimeout(load, tries < 30 ? 2000 : 3000);
      else if (data.tableBill && (data.tableBill.paying || (billReturn && data.tableBill.status !== "paid")) && tries < 90) timer = setTimeout(load, 3000);
      else if (data.status === "paid") timer = setTimeout(load, data.ready ? (document.hidden ? 60000 : 15000) : document.hidden ? 15000 : tries < 24 ? 5000 : 10000);
      else if (data.dineIn && data.tableBill && !["paid", "closed"].includes(data.tableBill.status)) timer = setTimeout(load, 20000); // bill can still be paid from here
      else timer = null;
    };
    const onVisible = () => { if (!document.hidden && !timer && !stop) load(); };
    document.addEventListener("visibilitychange", onVisible);
    load();
    return () => { stop = true; clearTimeout(timer); document.removeEventListener("visibilitychange", onVisible); };
  }, [orderId, code, reloadKey, billReturn]);

  useEffect(() => {
    if (!o) return;
    const ready = o.status === "paid" && o.ready;
    if (wasReady.current === false && ready) {
      announceReady();
      // Also a phone notification from this page (same tag as the server's alert, so never two on screen).
      try {
        if (document.hidden && Notification.permission === "granted") {
          navigator.serviceWorker?.getRegistration("/").then((reg) => reg?.showNotification(`✅ Token #${o.token} is READY`, {
            body: `${o.shopName || "Your order"}: please collect it at the counter.`, tag: `ready-${orderId}`, renotify: true,
            requireInteraction: true, vibrate: [400, 150, 400, 150, 800], icon: "/brand/icon-192.png", data: { url: window.location.href },
          })).catch(() => {});
        }
      } catch {}
      try { document.title = `✅ READY · Token #${o.token}`; } catch {}
    }
    wasReady.current = ready;
  }, [o]);
  // Remember this table's bill on the phone, so scanning the table QR again shows "View bill & pay".
  useEffect(() => {
    if (!o?.dineIn || !o.table) return;
    try {
      localStorage.setItem(`pt_tab_${o.shopId}_${o.table}`, JSON.stringify({ orderId, code, at: Date.now() }));
      // Every order this phone placed at this table: "pay only my items" adds these up.
      const key = `pt_mine_${o.shopId}_${o.table}`;
      const list = JSON.parse(localStorage.getItem(key) || "[]").filter((m) => Date.now() - (m.at || 0) < 8 * 3600000);
      if (!list.some((m) => m.id === orderId)) list.push({ id: orderId, code, at: Date.now() });
      localStorage.setItem(key, JSON.stringify(list.slice(-40)));
    } catch {}
  }, [o?.dineIn, o?.table, o?.shopId, orderId, code]);

  // Remember today's token on this phone: opening the shop's QR again shows "Your token #12" at the top.
  useEffect(() => {
    if (!o?.token || !o.shopId || o.dineIn) return;
    try {
      const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date());
      localStorage.setItem(`pt_tok_${o.shopId}`, JSON.stringify({ id: orderId, c: code, token: o.token, day: today }));
    } catch {}
  }, [o?.token, o?.shopId, o?.dineIn, orderId, code]);

  // Tab title shows the token and shop, and flips to "Ready" so it's visible even from another tab.
  useEffect(() => {
    if (!o?.shopName) return;
    const ready = o.status === "paid" && o.ready;
    document.title = o.token ? `${ready ? "✅ Ready · " : ""}Token #${o.token} · ${o.shopName} · by Paytoken` : `${o.shopName} · by Paytoken`;
  }, [o]);

  if (error) return <p className="err">{t.notFound}</p>;
  if (!o) return <PaytokenLoader label={t.loading} />;

  const step = o.status === "handed_over" ? 4 : o.status === "paid" ? (o.ready ? 3 : 2) : 0;
  const fun = o.fun === true;
  const cash = o.paymentMode === "cash";
  const steps = [(cash && o.cashDue) || o.dineIn ? t.stepOrdered : t.stepPaid, t.stepPreparing, t.stepReady, t.stepCollected];

  return (
    <div className={`card${fun ? " token-fun-wrap" : ""}`} style={{ textAlign: "center", padding: 22 }}>
      {fun && <Confetti fire={burst} />}
      <div className="row" style={{ justifyContent: "space-between" }}>
        <span style={{ textAlign: "left" }}><strong>{o.shopName}</strong><ByPaytoken label={t.by} /></span>
        <div className="row" style={{ gap: 6 }}><HelpButton who="customer" shopId={o.shopId || ""} orderId={orderId} lang={lang} /><LangToggle lang={lang} setLang={setLang} label={t.language} /></div>
      </div>
      {o.token ? (
        <>
          <p style={{ fontSize: 18, fontWeight: 600, marginBottom: 0 }}>{t.yourToken}</p>
          {/* A cancelled order's token is shown faded, and no longer says "show it at the counter". */}
          <div style={o.status === "cancelled" ? { opacity: 0.35, filter: "grayscale(1)" } : undefined}>
            {fun ? (
              <div className={`token-fun${o.status === "paid" && o.ready ? " ready" : ""}`}><span key={`${o.token}-${o.ready}`}>{o.token}</span></div>
            ) : <div style={{ fontSize: 112, fontWeight: 800, lineHeight: 1, color: "var(--red)" }}>{o.token}</div>}
          </div>
          {o.addedTo && <p className="token-added">➕ {t.addedTo(o.token)}</p>}
          {o.status !== "cancelled" && <p style={{ margin: "6px 0 0" }}>{o.dineIn ? `${t.sentKitchen}. ${t.tableServe}` : o.table ? t.tableServe : t.showToken}</p>}
          {(o.table || o.pickupAt) && (
            <div className="token-tags">
              {o.table && <span className="token-tag">🍽️ {t.table(o.table)}</span>}
              {o.pickupAt && <span className="token-tag">⏰ {t.readyAt(slotLabel(o.pickupAt))}</span>}
            </div>
          )}
          {o.status === "paid" && <LiveClock label={t.live} locale={t.locale} ariaLabel={t.liveTime} />}
        </>
      ) : (
        <p style={{ fontSize: 20, fontWeight: 800 }}>{t.noToken}</p>
      )}

      {step > 0 && (
        fun ? (
          <div className="fun-steps" aria-label={t.progress} style={{ "--done": `${((step - 1) / 3) * 100}%` }}>
            <div className="fun-track" aria-hidden="true"><span /></div>
            {steps.map((label, i) => (
              <div key={label} className={`${i < step ? "on" : ""}${i === step - 1 && step < 4 ? " now" : ""}`}>
                <b aria-hidden="true">{["💳", "👨‍🍳", "🔔", "✅"][i]}</b><span>{label}</span>
              </div>
            ))}
          </div>
        ) : (
          <div className="steps" aria-label={t.progress}>
            {steps.map((label, i) => <div key={label} className={i < step ? "on" : ""}>{label}</div>)}
          </div>
        )
      )}

      {o.points && (o.points.earned > 0 || o.points.used > 0) && (
        <div className="pts-card" role="status">
          {o.points.earned > 0 && <b>{t.pts.earned(o.points.earned)}</b>}
          {o.points.used > 0 && <span>{t.pts.used(o.points.used)}</span>}
          {o.points.balance !== null && <span>{t.pts.balance(o.points.balance)} · {o.points.balance >= o.points.redeem ? t.pts.canUse(rupees(o.points.value)) : t.pts.toNext(o.points.redeem - o.points.balance, rupees(o.points.value))}</span>}
          {o.points.balance !== null && <div className="pts-bar" aria-hidden="true"><span style={{ width: `${Math.min(100, (o.points.balance / o.points.redeem) * 100)}%` }} /></div>}
        </div>
      )}
      {o.games && o.token && o.status === "paid" && !o.ready && !o.table && (
        <button type="button" className="game-cta" onClick={() => setGameOpen(true)}>
          <span className="game-cta-icons" aria-hidden="true">🥟🫖</span>
          <span><b>{t.games.title}</b><small>{t.games.gulp} · {t.games.tower}</small></span>
          <span aria-hidden="true">▶</span>
        </button>
      )}
      {gameOpen && <GameShell orderId={orderId} code={code} token={o.token} ready={o.status === "handed_over" || !!o.ready} t={t} onClose={() => setGameOpen(false)} />}

      {o.status === "awaiting_payment" && <PayCheck o={o} t={t} orderId={orderId} code={code} shopId={o.shopId} autoPay={search.get("pay") === "1"} onAgain={() => setReloadKey((k) => k + 1)} />}
      {o.cashDue && (
        <div className="cash-due" role="alert">
          <div className="cash-due-title">💵 {t.cashDue(rupees(o.amount))}</div>
          <div>{t.cashDueNote}</div>
        </div>
      )}
      {o.status === "paid" && !o.ready && (
        <div role="status" style={{ margin: "10px 0" }}>
          {o.etaMin && (
            <div className="eta">
              <span aria-hidden="true">⏱️</span> {t.eta(o.etaMin)}
              <div className="eta-bar"><span style={{ width: `${Math.max(8, 100 - Math.min(o.etaMin, 15) * 6)}%` }} /></div>
            </div>
          )}
          {o.pickupAt && new Date(o.pickupAt).getTime() - Date.now() > 20 * 60000
            ? <p style={{ fontWeight: 700, fontSize: 18, margin: "8px 0 0" }}>⏰ {t.laterNote(slotLabel(o.pickupAt))}</p>
            : <p style={{ fontWeight: 700, fontSize: 18, margin: "8px 0 0" }}>{t.ahead(o.ahead)}</p>}
          {o.etaMin && <p className="muted" style={{ fontSize: 12, margin: "2px 0 0" }}>{t.etaNote}</p>}
        </div>
      )}
      {o.status === "paid" && !o.ready && !o.dineIn && o.waAlert && !o.alertsOn && <p className="alert-on" role="status">💬 {t.waReady}</p>}
      {o.status === "paid" && !o.ready && !o.dineIn && !o.waAlert && <ReadyAlert orderId={orderId} code={code} t={t} alreadyOn={o.alertsOn} />}
      {o.cancelUntil && <CancelOrder orderId={orderId} code={code} until={o.cancelUntil} amount={o.amount} online={o.paymentMode === "cashfree"} t={t} onDone={() => setReloadKey((k) => k + 1)} />}
      {o.status === "paid" && o.ready && <div className="ready-box" role="alert">🔔 {t.readyNow}</div>}
      {o.status === "handed_over" && <p style={{ fontWeight: 700 }}>{t.collected}</p>}
      {o.status === "cancelled" && !o.refund && <p className="err">{t.cancelled}</p>}
      {o.refund && (
        <div className="refund-box" role="status">
          <b>{o.refund.byCustomer ? `✓ ${t.youCancelled}` : `😔 ${t.ranOut(o.refund.items.map((x) => `${x.qty} × ${tr(x.name)}`).join(", "))}`}</b>
          <span>{o.refund.how.includes("wallet") ? t.refundWallet(rupees(o.refund.amount)) : o.refund.how.includes("online") ? t.refundOnline(rupees(o.refund.amount)) : o.refund.how.includes("cash") ? t.refundCash(rupees(o.refund.amount)) : o.refund.how.includes("unpaid") ? (o.refund.byCustomer ? t.nothingToPay : t.refundLess(rupees(o.refund.amount))) : o.refund.how.includes("test") ? t.testRefund : t.refundOnline(rupees(o.refund.amount))}</span>
        </div>
      )}

      <ul style={{ listStyle: "none", padding: 0, textAlign: "left", marginTop: 16 }}>
        {o.items.filter((i) => i.qty > 0).map((i, idx) => (
          <li key={idx} className="row" style={{ justifyContent: "space-between", padding: "6px 0", borderBottom: "1px dashed var(--line)", flexWrap: "nowrap" }}>
            <span>
              {i.qty} × {tr(i.name)}{i.who ? <span className="muted"> · 👤 {i.who}</span> : null}
              {i.notes?.length > 0 && <span className="notes" style={{ display: "block" }}>{i.notes.map(noteLabel).join(" · ")}</span>}
            </span>
            <span>{rupees(i.qty * i.price)}</span>
          </li>
        ))}
      </ul>
      {o.shopMsgs?.length > 0 && (
        <div className="token-shopmsg" role="status" aria-live="polite">
          <b>💬 {t.fromShop}</b>
          {[...o.shopMsgs].reverse().map((m, k) => (
            <p key={m.at} className={k === 0 ? "latest" : ""}>{msgText(m, lang)} <small>{new Date(m.at).toLocaleTimeString("en-IN", { timeZone: "Asia/Kolkata", hour: "numeric", minute: "2-digit" })}</small></p>
          ))}
        </div>
      )}
      {(o.requests?.length > 0 || o.requestNote) && (
        <p className="token-requests" style={{ textAlign: "left" }}>🛍️ {t.needAsked} {[...cleanRequests(o.requests).map((c) => `${REQUEST_ICONS[c]} ${t.need?.[c] || c}`), ...(o.requestNote ? [`✏️ ${o.requestNote}`] : [])].join(" · ")}</p>
      )}
      {o.discount > 0 && <div className="row" style={{ justifyContent: "space-between", color: "#0b7a3b", fontWeight: 700 }}><span>🎁 {t.rewardLine}</span><span>−{rupees(o.discount)}</span></div>}
      <div className="row" style={{ justifyContent: "space-between", fontWeight: 800, fontSize: 18 }}>
        <span>{o.status === "cancelled" ? t.total : o.dineIn ? t.onBill : o.cashDue ? t.toPay : cash && o.token ? t.cashPaid : o.token ? t.paid : t.total}</span><span>{rupees(o.amount)}</span>
      </div>
      {o.paymentRef && <p className="muted" style={{ fontSize: 12 }}>{t.ref} {o.paymentRef}</p>}
      {o.token && ["paid", "handed_over"].includes(o.status) && !o.dineIn && o.waLink && (
        <div className="card wa-next" style={{ marginTop: 12, display: "grid", gap: 8 }}>
          <strong>💬 {t.waNext}</strong>
          <span className="muted" style={{ fontSize: 14 }}>{t.waNextNote}</span>
          <a href={o.waLink} target="_blank" rel="noreferrer" className="btn" style={{ background: "#25d366", color: "#08321a", fontWeight: 700 }}>{t.waOpen}</a>
        </div>
      )}
      {o.token && ["paid", "handed_over"].includes(o.status) && !o.dineIn && <AddToHome t={t} />}
      {o.token && o.paymentMode === "cashfree" && ["paid", "handed_over"].includes(o.status) && <p className="muted upi-lite-tip">💡 {t.upiLite}</p>}
      {o.token && ["paid", "handed_over"].includes(o.status) && !o.cashDue && !o.dineIn && (
        <p style={{ margin: "6px 0 0" }}><a className="btn-soft bill-link" href={`/bill/${orderId}?c=${encodeURIComponent(code)}`} target="_blank" rel="noreferrer">🧾 {t.getBill}</a></p>
      )}
      {o.dineIn && o.tableBill && (
        <div className="table-bill-box">
          <div>{t.tableSoFar(o.tableBill.orders, rupees(o.tableBill.amount))}</div>
          <PayBill orderId={orderId} code={code} bill={o.tableBill} t={t} mineKey={`pt_mine_${o.shopId}_${o.table}`} onChange={() => setReloadKey((k) => k + 1)} />
          {!["paid", "closed"].includes(o.tableBill.status) && <AskBill shopId={o.shopId} table={o.table} t={t} />}
        </div>
      )}
      {o.status === "handed_over" && o.canRate && <Feedback orderId={orderId} code={code} reviewUrl={o.reviewUrl} t={t} />}
      <Link href={`/s/${o.shopId}`} className="btn btn-soft" style={{ marginTop: 16, width: "100%" }}>{t.orderMore}</Link>
      <PoweredBy text={t.ownShop} />
    </div>
  );
}

// "Ask for the bill": rings the counter with the table number (same as Call waiter → Bill).
function AskBill({ shopId, table, t }) {
  const [state, setState] = useState("");
  const ask = async () => {
    setState("busy");
    try {
      const r = await fetch(`/api/shops/${shopId}/waiter`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ table, reason: "bill" }) });
      setState(r.ok ? "done" : "fail");
    } catch { setState("fail"); }
  };
  if (state === "done") return <p className="okmsg" role="status" style={{ margin: "8px 0 0" }}>{t.billAsked}</p>;
  return (
    <>
      <button type="button" className="btn btn-ok" style={{ width: "100%", marginTop: 10 }} disabled={state === "busy"} onClick={ask}>🧾 {t.askBill}</button>
      {state === "fail" && <p className="err" style={{ margin: "6px 0 0" }}>{t.callFailed}</p>}
    </>
  );
}

export default function TokenPage({ params }) {
  const { orderId } = use(params);
  return (
    <main className="wrap" style={{ maxWidth: 440, padding: "28px 16px" }}>
      <Suspense fallback={<PaytokenLoader />}>
        <TokenView orderId={orderId} />
      </Suspense>
    </main>
  );
}

// While a payment is being checked: the real answer from Cashfree (paid / bank still deciding / not done),
// "Try again" on the same order, and "Money was cut?" with the code the counter staff can look up.
function PayCheck({ o, t, orderId, code, shopId, autoPay, onAgain }) {
  const p = t.payc;
  const c = o.payCheck || { state: "none", age: o.createdAt ? Math.round((Date.now() - new Date(o.createdAt).getTime()) / 1000) : 0 };
  const [cut, setCut] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const late = c.state === "none" && c.age > 90;
  const failed = c.state === "failed";
  const retry = async () => {
    setBusy(true); setErr("");
    try {
      const r = await fetch(`/api/orders/${orderId}/retry-pay?c=${encodeURIComponent(code)}`, { method: "POST" });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) { setErr(j.error || p.retryFail); setBusy(false); return; }
      const { openCashfreeCheckout } = await import("@/lib/cashfreeCheckout");
      await openCashfreeCheckout({ paymentSessionId: j.paymentSessionId, env: j.env });
    } catch { setErr(p.retryFail); }
    setBusy(false);
  };
  // Scanned the counter's QR (?pay=1): open Cashfree's payment screen straight away, once.
  const autoTried = useRef(false);
  useEffect(() => {
    if (!autoPay || autoTried.current) return;
    autoTried.current = true;
    retry();
  }, [autoPay]); // eslint-disable-line react-hooks/exhaustive-deps
  if (autoPay && !failed && !late) return (
    <div className="pay-check" role="status" aria-live="polite">
      <b>{p.payNow} · ₹{o.amount}</b>
      <button type="button" className="btn btn-primary" style={{ width: "100%", marginTop: 8 }} disabled={busy} onClick={retry}>{busy ? "…" : p.payNow}</button>
      {err && <p className="err" style={{ marginTop: 6 }}>{err}</p>}
    </div>
  );
  return (
    <div className={`pay-check${failed || late ? " bad" : c.state === "confirming" ? " good" : ""}`} role="status" aria-live="polite">
      {failed ? <>
        <b>❌ {p.notDone}</b>
        <span>{c.reason === "dropped" ? p.dropped : c.reason === "expired" ? p.expired : p.failed}</span>
        <span className="muted">{p.noMoney}</span>
      </> : late ? <>
        <b>⚠️ {p.notYet}</b>
        <span>{p.notYetNote}</span>
      </> : c.state === "pending" ? <>
        <b>🏦 {p.bankDeciding}</b>
        <span>{t.payDontAgain}</span>
      </> : c.state === "confirming" ? <>
        <b>✅ {p.received}</b>
      </> : <>
        <b><span className="pay-spin" aria-hidden="true" /> {t.payChecking}</b>
        <span>{t.payDontAgain}</span>
      </>}
      <div className="pay-check-btns">
        {(failed || late) && c.canRetry && o.paymentMode === "cashfree" && <button type="button" className="btn btn-red" disabled={busy} onClick={retry}>🔁 {p.tryAgain} · {rupees(o.amount)}</button>}
        {(failed || late) && !c.canRetry && <a className="btn btn-red" href={`/s/${shopId}`}>{p.orderAgain}</a>}
        {!failed && <button type="button" className="btn-soft" onClick={onAgain}>{t.checkAgain}</button>}
        {(c.age > 15 || failed) && <button type="button" className="btn-soft" onClick={() => setCut((v) => !v)}>💸 {p.cutQ}</button>}
      </div>
      {err && <span className="err">{err}</span>}
      {cut && (
        <div className="pay-cut">
          <span>{p.cutShow}</span>
          <div className="pay-cut-code">{o.refCode}</div>
          <span><b>{rupees(o.amount)}</b>{c.utr ? <> · UTR <b>{c.utr}</b></> : null}{o.createdAt ? <> · {new Date(o.createdAt).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" })}</> : null}</span>
          <ol>
            <li>{p.cut1}</li>
            <li>{p.cut2}</li>
            <li>{p.cut3}</li>
          </ol>
        </div>
      )}
    </div>
  );
}
