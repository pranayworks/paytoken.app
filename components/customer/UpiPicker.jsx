"use client";
import { useEffect, useState } from "react";

const APPS = [["gpay", "GPay"], ["phonepe", "PhonePe"], ["paytm", "Paytm"], ["bhim", "BHIM"]];

// "Open UPI app directly": one big "Pay with UPI" button opens the phone's own list of UPI apps (Android), plus
// GPay / PhonePe / Paytm buttons. Nothing opens by itself: the app used last time is only marked and shown first,
// so a customer is never stuck in one app.
export default function UpiPicker({ links, amount, t, onOpened, onFallback, onClose, fallbackLabel = "" }) {
  const [opening, setOpening] = useState("");
  const [last, setLast] = useState("");
  const [android, setAndroid] = useState(false);
  useEffect(() => {
    try { setLast(localStorage.getItem("pt_upi_app") || ""); } catch {}
    setAndroid(/Android/i.test(navigator.userAgent));
  }, []);
  const open = (key) => {
    const url = links[key] || links.default;
    try { if (key !== "default") localStorage.setItem("pt_upi_app", key); } catch {}
    setOpening(key);
    window.location.href = url;
    setTimeout(onOpened, 1500); // back from the UPI app → the token page is already showing
  };
  const shown = APPS.filter(([k]) => links[k]).sort(([a], [b]) => (a === last ? -1 : b === last ? 1 : 0));
  return (
    <div className="sheet-backdrop" role="dialog" aria-modal="true" aria-label={t.payWith(amount)} onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div className="sheet upi-sheet">
        <h3 style={{ margin: "0 0 12px" }}>{t.payWith(amount)}</h3>
        {android && links.default && (
          <button type="button" className="btn btn-red upi-any" onClick={() => open("default")} disabled={!!opening}>{t.upiAnyApp}</button>
        )}
        <div className="upi-grid">
          {shown.map(([k, label]) => (
            <button key={k} type="button" className={`upi-app${k === last ? " upi-app-last" : ""}`} onClick={() => open(k)} disabled={!!opening}>
              {label}{k === last && <small>{t.upiLast}</small>}
            </button>
          ))}
          {!android && <button type="button" className="upi-app" onClick={() => open("default")} disabled={!!opening}>{t.otherUpi}</button>}
        </div>
        {opening && <p className="muted" role="status" style={{ textAlign: "center", margin: "12px 0 0" }}>{t.upiOpening}</p>}
        <button type="button" className="cup-name-btn" style={{ marginTop: 14 }} onClick={onFallback}>{fallbackLabel || t.upiNoApp}</button>
      </div>
    </div>
  );
}
