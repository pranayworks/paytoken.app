import { thumbOf } from "@/lib/photoUrl";
import { rupees } from "@/lib/format";
import DietMark from "@/components/customer/DietMark";

// A small food picture from the item's English name; none when nothing fits (cleaner than a random one).
const ICONS = [
  [["coffee"], "☕"], [["tea", "chai"], "🍵"], [["juice", "shake", "lassi", "soda", "water", "beverage", "drink", "milk"], "🥤"],
  [["biryani", "rice", "meals", "pulao", "thali", "curry", "dal"], "🍛"], [["burger"], "🍔"], [["pizza"], "🍕"], [["sandwich"], "🥪"],
  [["noodle", "chowmein", "maggi"], "🍜"], [["dosa", "idli", "vada", "uttapam", "upma", "pongal", "poori", "puri"], "🥞"],
  [["samosa", "puff", "momo", "roll", "frankie"], "🥟"], [["chicken", "kebab", "tandoori", "65", "mutton", "fish"], "🍗"],
  [["fries"], "🍟"], [["cake", "pastry", "brownie", "sweet", "dessert", "ice cream", "kulfi", "gulab"], "🍰"], [["egg", "omelette"], "🍳"],
  [["biscuit", "cookie"], "🍪"], [["cigar"], "🚬"],
];
const icon = (item) => {
  const s = `${item.en ?? item.name} ${item.enCat ?? item.category}`.toLowerCase(); // English names decide the icon
  return ICONS.find(([words]) => words.some((w) => s.includes(w)))?.[1] || null;
};

// One menu item. Once in the cart it shows − qty +. For drinks, + opens the
// customisation sheet; − removes the most recently added cup.
export default function ItemCard({ item, qty, popular, t, onAdd, onMinus, browse = false, onPay = null, onCustomise = null }) {
  const counter = item.counter_only || !(item.price > 0); // free or counter-only items are bought at the counter
  // Name and price on top, buttons in a full-width row underneath: fits any phone width (and the 2-column grid),
  // so long names and the "Popular today" badge never get squeezed by the buttons.
  return (
    <div className="card item-card">
      <div className="item-main">
        {item.photo_url ? <img className="item-photo" src={thumbOf(item.photo_url)} alt={item.name} loading="lazy" decoding="async" width={84} height={84}
            onError={(e) => { if (e.currentTarget.src !== item.photo_url) e.currentTarget.src = item.photo_url; }} />
          : icon(item) && <span className="item-icon" aria-hidden="true">{icon(item)}</span>}
        <div className="item-text">
          {popular && <span className="badge item-badge">★ {t.popular}</span>}
          <div className="item-title"><DietMark diet={item.diet} label={t.diet?.[item.diet]} /><span>{item.name}</span></div>
          {item.description && <div className="item-desc">{item.description}</div>}
          {!counter && <div style={{ fontWeight: 800 }}>{rupees(item.price)}{item.day_price ? <span className="night-tag" title={t.nightTag}> 🌙</span> : null}{item.spice && <span className="item-spice" title={t.spiceLevel}> 🌶</span>}</div>}
          {onCustomise && !browse && !counter && <button type="button" className="cup-name-btn" onClick={onCustomise}>⚙️ {t.customiseLink}</button>}
          {item.stock !== null && item.stock !== undefined && item.stock <= 5 && <div className="item-left">{t.onlyLeft(item.stock)}</div>}
        </div>
      </div>
      {browse ? null : counter ? (
        <div className="item-actions"><span className="btn-soft item-counter">{t.counter}</span></div>
      ) : qty ? (
        <div className="item-actions item-stepper">
          <button className="btn-soft" style={{ width: 44, padding: 0, fontSize: 22 }} onClick={onMinus} aria-label={t.oneLess(item.name)}>−</button>
          <span key={qty} className="bump" style={{ minWidth: 22, textAlign: "center", fontWeight: 800, fontSize: 18 }}>{qty}</span>
          <button className="btn-soft" style={{ width: 44, padding: 0, fontSize: 22 }} onClick={onAdd} aria-label={t.oneMore(item.name)}>+</button>
        </div>
      ) : onPay ? (
        <div className="item-actions">
          <button className="btn-red item-pay" onClick={onPay} aria-label={t.payFor(item.name)}>⚡ {t.payNow(rupees(item.price))}</button>
          <button className="btn-soft item-add" onClick={onAdd}>+ {t.add}</button>
        </div>
      ) : (
        <div className="item-actions"><button className="btn-red item-pay" onClick={onAdd}>{t.add}</button></div>
      )}
    </div>
  );
}
