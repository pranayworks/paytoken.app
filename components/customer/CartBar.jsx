import { rupees } from "@/lib/format";

// Floating cart pill at the bottom: "2 items · ₹40 · View cart" and "⚡ Pay ₹40" (pay in one tap).
// It bounces each time something is added.
export default function CartBar({ count, total, t, onOpen, onPay }) {
  if (!count) return null;
  return (
    <div className="cart-float">
      <div className="cart-pill" key={count}>
        <button type="button" className="cartbar-view" onClick={onOpen}>
          <span className="cart-count" aria-hidden="true">{count}</span>
          <span className="cart-text"><b>{rupees(total)}</b><small>{t.items(count)} · {t.viewCart}</small></span>
        </button>
        {onPay
          ? <button className="cart-pay" onClick={onPay}>⚡ {t.payNow(rupees(total))}</button>
          : <button className="cart-pay" onClick={onOpen}>{t.viewCart} →</button>}
      </div>
    </div>
  );
}
