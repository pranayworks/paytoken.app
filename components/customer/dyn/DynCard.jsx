import { thumbOf } from "@/lib/photoUrl";
import { rupees } from "@/lib/format";
import DietMark from "@/components/customer/DietMark";
import { foodIcon } from "@/components/customer/dyn/foodIcon";

// One item on the new menu. Big photo card (photos on) or a compact row (photos off).
// + adds straight away (quick add); tapping the card opens the details sheet (when on).
export default function DynCard({ item, qty, popular, fav, t, browse, big, quick, onAdd, onMinus, onOpen, onFav, onPay, idx = 0, deal = null }) {
  const counter = item.counter_only || !(item.price > 0);
  const ph = item.photo_url;
  const low = item.stock !== null && item.stock !== undefined && item.stock <= 5;
  const action = browse ? null : counter ? <span className="dyn-counter">{t.counter}</span> : qty ? (
    <div className="dyn-step" onClick={(e) => e.stopPropagation()}>
      <button type="button" onClick={(e) => onMinus(e.currentTarget)} aria-label={t.oneLess(item.name)}>−</button>
      <span key={qty} className="dyn-qty">{qty}</span>
      <button type="button" onClick={(e) => onAdd(e.currentTarget)} aria-label={t.oneMore(item.name)}>+</button>
    </div>
  ) : (
    <button type="button" className="dyn-add" onClick={(e) => { e.stopPropagation(); onAdd(e.currentTarget); }} aria-label={`${t.add} ${item.name}`}>{quick ? "+" : <>{t.add} <b>+</b></>}</button>
  );
  const open = onOpen ? () => onOpen(item) : undefined;
  return (
    <article className={`dyn-card${big ? " big" : " row"}${qty ? " in-cart" : ""}`} style={{ "--i": Math.min(idx, 12) }}>
      <div className={`dyn-media${ph ? "" : " no-photo"}`} onClick={open} role={open ? "button" : undefined} tabIndex={open ? 0 : undefined}
        aria-label={open ? t.dyn.details(item.name) : undefined} onKeyDown={open ? (e) => (e.key === "Enter" || e.key === " ") && open() : undefined}>
        <span className="dyn-emoji" aria-hidden="true">{foodIcon(item)}</span>
        {ph && <img src={thumbOf(ph)} alt={item.name} loading="lazy" decoding="async"
          onError={(e) => { const el = e.currentTarget; if (!el.dataset.tried && el.src !== ph) { el.dataset.tried = "1"; el.src = ph; } else el.style.display = "none"; }} />}
        {deal ? <span className="dyn-badge deal">🎉 {deal.tag}</span> : popular && <span className="dyn-badge" title={t.popular}>{big ? `★ ${t.popular}` : "★"}</span>}
        {onFav && <button type="button" className={`dyn-heart${fav ? " on" : ""}`} aria-pressed={fav} aria-label={fav ? t.dyn.unfav(item.name) : t.dyn.fav(item.name)}
          onClick={(e) => { e.stopPropagation(); onFav(item); }}>{fav ? "❤️" : "🤍"}</button>}
        {big && action && <div className="dyn-action">{action}</div>}
      </div>
      <div className="dyn-body" onClick={open}>
        <div className="dyn-name"><DietMark diet={item.diet} label={t.diet?.[item.diet]} /><span>{item.name}</span></div>
        {item.description && <p className="dyn-desc">{item.description}</p>}
        <div className="dyn-meta">
          {!counter && (deal?.price !== undefined && deal.price < item.price
            ? <><s className="dyn-was">{rupees(item.price)}</s><b className="dyn-price deal">{rupees(deal.price)}</b></>
            : <b className="dyn-price">{rupees(item.price)}</b>)}
          {item.day_price ? <span title={t.nightTag}>🌙</span> : null}
          {item.spice && <span title={t.spiceLevel}>🌶</span>}
          {low && <span className="dyn-low">{t.onlyLeft(item.stock)}</span>}
        </div>
        {!browse && !counter && !qty && onPay && <button type="button" className="dyn-pay" onClick={(e) => { e.stopPropagation(); onPay(); }} aria-label={t.payFor(item.name)}>⚡ {t.payNow(rupees(deal?.price !== undefined && deal.price < item.price ? deal.price : item.price))}</button>}
      </div>
      {!big && action && <div className="dyn-action">{action}</div>}
    </article>
  );
}
