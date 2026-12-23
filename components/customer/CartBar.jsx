import { rupees } from "@/lib/format";

// Bottom bar: "Pay ₹24" pays in one tap (cart details stay one tap away under "Cart").
export default function CartBar({ count, total, t, onOpen, onPay }) {
  if (!count) return null;
  return (
    <div style={{ position: "fixed", left: 0, right: 0, bottom: 0, background: "var(--ink)", color: "var(--bg)", padding: "12px 16px calc(12px + env(safe-area-inset-bottom))", zIndex: 5 }}>
      <div className="wrap row" style={{ maxWidth: 760, justifyContent: "space-between", padding: 0 }}>
        <button type="button" key={count} className="bump cartbar-view" onClick={onOpen}>🛒 {t.items(count)} · {rupees(total)} <u>{t.viewCart}</u></button>
        {onPay
          ? <button className="btn-tur" style={{ fontSize: 18, minHeight: 50, fontWeight: 800 }} onClick={onPay}>⚡ {t.payNow(rupees(total))}</button>
          : <button className="btn-tur" style={{ fontSize: 17, minHeight: 48 }} onClick={onOpen}>{t.viewCart} →</button>}
      </div>
    </div>
  );
}
