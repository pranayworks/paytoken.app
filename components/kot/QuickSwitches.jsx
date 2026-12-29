"use client";
import { useState } from "react";
import { supabaseBrowser } from "@/lib/supabaseBrowser";
import { useTr } from "@/components/owner/OwnerShell";

// "Problem? Pause it": the owner or manager can stop QR orders, or switch to cash only, in one tap,
// and turn them back on just as fast. Customers are told clearly what to do.
export default function QuickSwitches({ shop, compact = false }) {
  const tr = useTr();
  const can = ["owner", "manager"].includes(shop.role || "owner");
  const [qr, setQr] = useState(shop.accepting_orders !== false);
  const [upi, setUpi] = useState(shop.upi_paused !== true);
  const [busy, setBusy] = useState("");
  const [err, setErr] = useState("");
  if (!can) return null;
  const set = async (kind, value) => {
    const ask = kind === "qr"
      ? (value ? tr("Turn QR orders back on?") : tr("Pause QR orders? Customers will see \"Please order at the counter\" until you turn it back on."))
      : (value ? tr("Turn UPI payments back on?") : tr("Switch to cash only? Customers can still order by QR and pay at the counter."));
    if (!window.confirm(ask)) return;
    setBusy(kind); setErr("");
    try {
      const { data } = await supabaseBrowser().auth.getSession();
      const r = await fetch(`/api/shops/${shop.id}/pause`, { method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${data.session?.access_token || ""}` }, body: JSON.stringify({ [kind]: value }) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(j.error || "Could not save. Please try again.");
      if (kind === "qr") setQr(value); else setUpi(value);
    } catch (e) { setErr(tr(e.message)); }
    setBusy("");
  };
  const online = shop.payment_mode === "cashfree" || shop.payment_mode === "test";
  // Compact: two small on/off pills in the Live orders top bar.
  if (compact) return (
    <>
      <button type="button" className={`kot-chip sw-pill ${qr ? "ok" : "bad"}`} disabled={!!busy} onClick={() => set("qr", !qr)} title={qr ? tr("⏸️ Pause QR orders") : ""}>
        <i aria-hidden="true" /> {qr ? tr("QR orders on") : tr("QR orders PAUSED")}
      </button>
      {online && qr && (
        <button type="button" className={`kot-chip sw-pill ${upi ? "ok" : "warn"}`} disabled={!!busy} onClick={() => set("upi", !upi)} title={upi ? tr("💵 Cash only for now") : ""}>
          <i aria-hidden="true" /> {upi ? tr("UPI on") : tr("Cash only")}
        </button>
      )}
      {err && <span className="err" role="alert">{err}</span>}
    </>
  );
  return (
    <div className={`card quick-sw${!qr || !upi ? " paused" : ""}`}>
      {!qr && <p className="quick-sw-alert">⏸️ <strong>{tr("QR orders are PAUSED.")}</strong> {tr("Customers are asked to order at the counter.")}</p>}
      {qr && !upi && <p className="quick-sw-alert">💵 <strong>{tr("Cash only right now.")}</strong> {tr("UPI is off; customers order by QR and pay at the counter.")}</p>}
      <div className="quick-sw-row">
        <span>{qr ? "🟢" : "🔴"} {tr("QR orders")}</span>
        <button type="button" className={qr ? "btn-soft" : "btn-ok"} disabled={!!busy} onClick={() => set("qr", !qr)}>{busy === "qr" ? tr("Please wait…") : qr ? tr("⏸️ Pause QR orders") : tr("▶️ Turn QR orders on")}</button>
      </div>
      {online && qr && (
        <div className="quick-sw-row">
          <span>{upi ? "🟢" : "🔴"} {tr("UPI payments")}</span>
          <button type="button" className={upi ? "btn-soft" : "btn-ok"} disabled={!!busy} onClick={() => set("upi", !upi)}>{busy === "upi" ? tr("Please wait…") : upi ? tr("💵 Cash only for now") : tr("▶️ Turn UPI back on")}</button>
        </div>
      )}
      {err && <p className="err" role="alert" style={{ margin: 0 }}>{err}</p>}
    </div>
  );
}
