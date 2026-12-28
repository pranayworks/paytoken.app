"use client";
import { useEffect, useRef } from "react";

// Bottom sheet used for the cart preview, wallet and drink customisation.
// Focus moves to the sheet ONCE when it opens. (Refocusing on every re-render pulled focus out of the
// box being typed in, which closed the phone keyboard after every digit.)
export default function Sheet({ title, onClose, busy = false, closeLabel = "Close", children }) {
  const ref = useRef(null);
  const closeRef = useRef(onClose);
  const busyRef = useRef(busy);
  closeRef.current = onClose;
  busyRef.current = busy;
  useEffect(() => {
    if (!ref.current?.contains(document.activeElement)) ref.current?.focus({ preventScroll: true });
    const esc = (e) => e.key === "Escape" && !busyRef.current && closeRef.current?.();
    window.addEventListener("keydown", esc);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { window.removeEventListener("keydown", esc); document.body.style.overflow = prev; };
  }, []);

  return (
    <div className="sheet-backdrop" onClick={(e) => e.target === e.currentTarget && !busy && onClose()}>
      <div className="sheet" role="dialog" aria-modal="true" aria-label={title} tabIndex={-1} ref={ref}>
        <div className="row" style={{ justifyContent: "space-between", marginBottom: 10 }}>
          <h2 style={{ fontSize: 22 }}>{title}</h2>
          <button className="btn-soft" onClick={onClose} disabled={busy} aria-label={closeLabel} style={{ width: 44, padding: 0, fontSize: 20 }}>×</button>
        </div>
        {children}
      </div>
    </div>
  );
}
