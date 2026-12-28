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
  const ph = item.photo_url, ic = icon(item);
  const actions = browse ? null : counter ? (
    <div className="item-actions"><span className="btn-soft item-counter">{t.counter}</span></div>
  ) : qty ? (
    <div className="item-actions item-stepper">
      <button className="btn-soft" onClick={onMinus} aria-label={t.oneLess(item.name)}>−</button>
      <span key={qty} className="bump">{qty}</span>
      <button className="btn-soft" onClick={onAdd} aria-label={t.oneMore(item.name)}>+</button>
    </div>
  ) : (
    <div className="item-actions"><button className="btn-soft item-add" onClick={onAdd}>{t.add} <b aria-hidden="true">+</b></button></div>
  );
  // Name, price and details on the left; a big photo on the right with the ADD button sitting on it
  // (the layout people know from food apps). "⚡ Pay" stays one tap under the price.
  return (
    <div className={`card item-card${ph ? " has-photo" : ""}`}>
      <div className="item-main">
        <div className="item-text">
          {popular && <span className="badge item-badge">★ {t.popular}</span>}
          <div className="item-title"><DietMark diet={item.diet} label={t.diet?.[item.diet]} /><span>{item.name}</span></div>
          {!counter && <div className="item-price">{rupees(item.price)}{item.day_price ? <span className="night-tag" title={t.nightTag}> 🌙</span> : null}{item.spice && <span className="item-spice" title={t.spiceLevel}> 🌶</span>}</div>}
          {item.description && <div className="item-desc">{item.description}</div>}
          {onCustomise && !browse && !counter && <button type="button" className="cup-name-btn" onClick={onCustomise}>⚙️ {t.customiseLink}</button>}
          {item.stock !== null && item.stock !== undefined && item.stock <= 5 && <div className="item-left">{t.onlyLeft(item.stock)}</div>}
          {!browse && !counter && !qty && onPay && <button className="item-pay" onClick={onPay} aria-label={t.payFor(item.name)}>⚡ {t.payNow(rupees(item.price))}</button>}
        </div>
        <div className={`item-media${ph ? "" : " no-photo"}`}>
          {ph ? <img className="item-photo" src={thumbOf(ph)} alt={item.name} loading="lazy" decoding="async" width={112} height={112}
              onError={(e) => { if (e.currentTarget.src !== ph) e.currentTarget.src = ph; }} />
            : <span className="item-icon" aria-hidden="true">{ic || "🍽️"}</span>}
          {actions}
        </div>
      </div>
    </div>
  );
}
