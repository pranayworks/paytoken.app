"use client";
import { use, useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useLang } from "@/lib/i18n";
import { COURT_T } from "@/lib/courtText";
import { rupees } from "@/lib/format";
import { runKey } from "@/lib/court";
import { openCashfreeCheckout, preloadCashfree } from "@/lib/cashfreeCheckout";

// Food court pay screen: one card per shop. UPI shops are paid one after another (each payment goes to that
// shop's own account, then Cashfree brings the customer back here); cash shops already have their token.
export default function CourtPay({ params }) {
  const { slug } = use(params);
  const { lang } = useLang();
  const t = COURT_T[lang] || COURT_T.en;
  const [run, setRun] = useState(null);
  const [live, setLive] = useState({}); // orderId -> { status, token, cashDue }
  const [busy, setBusy] = useState("");
  const [err, setErr] = useState("");
  const tries = useRef(0);

  useEffect(() => {
    try { setRun(JSON.parse(localStorage.getItem(runKey(slug)) || "null")); } catch { setRun(null); }
  }, [slug]);

  const orders = (run?.orders || []).filter((o) => o.orderId || o.error);
  const poll = useCallback(async () => {
    const got = await Promise.all((run?.orders || []).filter((o) => o.orderId).map(async (o) => {
      const r = await fetch(`/api/orders/${o.orderId}?c=${encodeURIComponent(o.code)}`, { cache: "no-store" }).catch(() => null);
      const j = r?.ok ? await r.json().catch(() => null) : null;
      return [o.orderId, j ? { status: j.status, token: j.token, cashDue: j.cashDue, payCheck: j.payCheck } : null];
    }));
    setLive((p) => ({ ...p, ...Object.fromEntries(got.filter(([, v]) => v)) }));
  }, [run]);
  const isPaid = (o) => ["paid", "handed_over"].includes(live[o.orderId]?.status);
  const waitingUpi = orders.filter((o) => o.orderId && (o.mode === "cashfree" || o.mode === "phonepe") && !isPaid(o) && live[o.orderId]?.status !== "cancelled");

  // Check every 2–3 s while a payment is still open (and right after coming back from Cashfree).
  useEffect(() => {
    if (!run) return;
    poll();
    const iv = setInterval(() => { if (tries.current++ < 120) poll(); }, tries.current < 20 ? 2000 : 3000);
    return () => clearInterval(iv);
  }, [run, poll]);
  useEffect(() => { if (waitingUpi.some((o) => o.mode === "cashfree")) preloadCashfree(); }, [waitingUpi.length]); // eslint-disable-line react-hooks/exhaustive-deps

  const pay = async (o) => {
    setErr(""); setBusy(o.orderId);
    try {
      if (o.mode === "phonepe" && o.redirectUrl) { window.location.href = o.redirectUrl; return; }
      // The first try uses the payment made with the order; after that (or if it expired) a fresh one.
      let session = o.usedSession ? null : o.sessionId;
      if (!session) {
        const r = await fetch(`/api/orders/${o.orderId}/retry-pay`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ code: o.code }) });
        const j = await r.json().catch(() => ({}));
        if (!r.ok || !j.paymentSessionId) throw new Error(j.error || "Payment could not start. Please try again.");
        session = j.paymentSessionId;
      }
      const next = { ...run, orders: run.orders.map((x) => (x.orderId === o.orderId ? { ...x, usedSession: true } : x)) };
      try { localStorage.setItem(runKey(slug), JSON.stringify(next)); } catch { /* ignore */ }
      setRun(next);
      const res = await openCashfreeCheckout({ paymentSessionId: session, env: o.env });
      if (res?.error) throw new Error("Payment was not completed. Please try again.");
    } catch (e) {
      setErr(e.message || "Payment could not start.");
    }
    setBusy("");
  };

  if (!run || !orders.length) return (
    <main className="court"><div className="court-wrap"><p className="court-empty">{t.noRun}</p><Link className="btn btn-primary" href={`/c/${slug}`}>{t.back}</Link></div></main>
  );

  const nextUp = waitingUpi[0];
  const allDone = !waitingUpi.length;
  return (
    <main className="court">
      <div className="court-wrap">
        <header className="court-head">
          <h1>{t.payTitle}</h1>
          <p className="court-how">{allDone ? t.done : t.payHow}</p>
          {!allDone && <p className="court-left" role="status">{t.stillOne(waitingUpi.length)}</p>}
        </header>
        {err && <p className="err" role="alert">{err}</p>}
        <ul className="court-run">
          {orders.map((o) => {
            const l = live[o.orderId] || {};
            const paid = isPaid(o);
            const cash = o.mode === "cash";
            return (
              <li key={o.orderId || o.shopId} className={`court-run-card${paid ? " is-paid" : ""}${o.error ? " is-failed" : ""}`}>
                <div className="court-run-head"><strong>{o.shopName}</strong><span>{rupees(o.amount)}</span></div>
                {o.error ? <p className="court-note">{t.failed}: {o.error}</p> : paid ? (
                  <>
                    <div className="court-token"><span>{t.token}</span><b>{l.token ?? "…"}</b></div>
                    {cash && l.cashDue !== false && <p className="court-cash">💵 {t.cashDue(rupees(o.amount))}</p>}
                    <Link className="court-link" href={`/s/${o.shopId}/o/${o.orderId}?c=${o.code}`}>{t.open2} →</Link>
                  </>
                ) : l.status === "cancelled" ? <p className="court-note">{t.notPaid}</p> : (
                  o === nextUp ? (
                    <button type="button" className="btn btn-primary court-paybtn" disabled={!!busy} onClick={() => pay(o)}>
                      {busy === o.orderId ? "…" : o.usedSession ? `${t.tryAgain} · ${rupees(o.amount)}` : t.payNow(rupees(o.amount), o.shopName)}
                    </button>
                  ) : <p className="court-note">{o.usedSession ? t.waiting : `${t.next}…`}</p>
                )}
              </li>
            );
          })}
        </ul>
        <Link className="court-back" href={`/c/${slug}`}>← {t.back}</Link>
      </div>
    </main>
  );
}
