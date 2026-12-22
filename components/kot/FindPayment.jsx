"use client";
import { useState } from "react";
import { supabaseBrowser } from "@/lib/supabaseBrowser";
import { useTr } from "@/components/owner/OwnerShell";
import { rupees } from "@/lib/format";

// "Customer says money was cut but no token": type the code on their screen (or the amount) and check.
export default function FindPayment({ shopId, onFound }) {
  const tr = useTr();
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const [busy, setBusy] = useState(false);
  const [res, setRes] = useState(null);
  const [err, setErr] = useState("");
  const find = async (e) => {
    e.preventDefault();
    if (!q.trim()) return;
    setBusy(true); setErr(""); setRes(null);
    const { data } = await supabaseBrowser().auth.getSession();
    const r = await fetch(`/api/shops/${shopId}/orders/find?q=${encodeURIComponent(q.trim())}`, { headers: { Authorization: `Bearer ${data.session?.access_token || ""}` } }).catch(() => null);
    const j = r ? await r.json().catch(() => ({})) : {};
    setBusy(false);
    if (!r?.ok) return setErr(j.error || tr("No internet. Please try again."));
    setRes(j.results || []);
    if ((j.results || []).some((x) => x.status === "paid")) onFound?.();
  };
  const say = (x) => x.status === "paid" ? `✅ ${tr("Paid. Token #{t}", { t: x.token })}`
    : x.status === "handed_over" ? `✅ ${tr("Paid, already handed over (token #{t})", { t: x.token })}`
    : x.status === "awaiting_payment" ? `⏳ ${tr("Money NOT received yet. Don't hand over. If the customer's money was cut, it goes back to them automatically.")}`
    : `❌ ${tr("Cancelled / not paid")}`;
  if (!open) return <button type="button" className="btn-soft find-pay-open" onClick={() => setOpen(true)}>💳 {tr("Money cut but no token? Check here")}</button>;
  return (
    <div className="card find-pay">
      <form onSubmit={find} className="row" style={{ gap: 8 }}>
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={tr("Code on customer's screen, or amount")} aria-label={tr("Code or amount")} style={{ flex: "1 1 180px", textTransform: "uppercase" }} autoFocus />
        <button className="btn-red" disabled={busy}>{busy ? tr("Checking…") : tr("Check")}</button>
        <button type="button" className="btn-soft" onClick={() => { setOpen(false); setRes(null); setQ(""); }}>✕</button>
      </form>
      {err && <p className="err" style={{ margin: 0 }}>{err}</p>}
      {res && !res.length && <p className="muted" style={{ margin: 0 }}>{tr("No order found today with that code or amount.")}</p>}
      {res?.map((x) => (
        <div key={x.code} className="find-pay-row">
          <b>{x.code}</b> · {rupees(x.amount)} · {new Date(x.at).toLocaleTimeString("en-IN", { timeZone: "Asia/Kolkata", hour: "numeric", minute: "2-digit" })}
          <div>{say(x)}</div>
        </div>
      ))}
    </div>
  );
}
