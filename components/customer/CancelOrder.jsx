"use client";
import { useEffect, useState } from "react";
import { rupees } from "@/lib/format";

// "Ordered the wrong thing?" Cancel for 1 minute after paying, until the kitchen marks it ready.
export default function CancelOrder({ orderId, code, until, amount, online, t, onDone }) {
  const [left, setLeft] = useState(() => Math.max(0, Math.ceil((new Date(until) - Date.now()) / 1000)));
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  useEffect(() => {
    const id = setInterval(() => setLeft(Math.max(0, Math.ceil((new Date(until) - Date.now()) / 1000))), 1000);
    return () => clearInterval(id);
  }, [until]);
  if (left <= 0 && !err) return null;
  const go = async () => {
    if (!window.confirm(online ? t.cancelAskOnline(rupees(amount)) : t.cancelAsk)) return;
    setBusy(true); setErr("");
    const r = await fetch(`/api/orders/${orderId}/cancel`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ code }) }).catch(() => null);
    const j = r ? await r.json().catch(() => ({})) : {};
    setBusy(false);
    if (r?.ok) return onDone();
    setErr(j.error || t.err.failed);
  };
  return (
    <div className="cancel-box">
      {left > 0 && <button type="button" className="btn-soft" onClick={go} disabled={busy}>{busy ? "…" : t.cancelBtn(left)}</button>}
      {err && <p className="err" role="alert" style={{ margin: 0 }}>{err}</p>}
    </div>
  );
}
