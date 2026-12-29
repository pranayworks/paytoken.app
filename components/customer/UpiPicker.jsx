"use client";
import { useEffect, useRef, useState } from "react";

const APPS = [["gpay", "GPay"], ["phonepe", "PhonePe"], ["paytm", "Paytm"], ["bhim", "BHIM"]];

// "Open UPI app directly": GPay / PhonePe / Paytm buttons on our own page. The app the customer used last time
// opens by itself next time (one less tap). Then the token page takes over and waits for the payment.
export default function UpiPicker({ links, amount, t, onOpened, onFallback, onClose, fallbackLabel = "" }) {
  const [opening, setOpening] = useState("");
  const tried = useRef(false);
  const open = (key) => {
    const url = links[key] || links.default;
    try { localStorage.setItem("pt_upi_app", key); } catch {}
    setOpening(key);
    window.location.href = url;
    setTimeout(onOpened, 1500); // back from the UPI app → the token page is already showing
  };
  useEffect(() => {
    if (tried.current) return;
    tried.current = true;
    let last = "";
    try { last = localStorage.getItem("pt_upi_app") || ""; } catch {}
    if (last && links[last]) open(last);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const shown = APPS.filter(([k]) => links[k]);
  return (
    <div className="sheet-backdrop" role="dialog" aria-modal="true" aria-label={t.payWith(amount)} onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div className="sheet upi-sheet">
        <h3 style={{ margin: "0 0 12px" }}>{t.payWith(amount)}</h3>
        <div className="upi-grid">
          {shown.map(([k, label]) => (
            <button key={k} type="button" className="upi-app" onClick={() => open(k)} disabled={!!opening}>{label}</button>
          ))}
          <button type="button" className="upi-app" onClick={() => open("default")} disabled={!!opening}>{t.otherUpi}</button>
        </div>
        {opening && <p className="muted" role="status" style={{ textAlign: "center", margin: "12px 0 0" }}>{t.upiOpening}</p>}
        <button type="button" className="cup-name-btn" style={{ marginTop: 14 }} onClick={onFallback}>{fallbackLabel || t.upiNoApp}</button>
      </div>
    </div>
  );
}
