"use client";
import { useEffect, useRef, useState } from "react";
import Sheet from "@/components/customer/Sheet";
import DietMark from "@/components/customer/DietMark";
import { optionsFor, cleanNotes, SPICE_LEVELS, hasOptions } from "@/lib/options";
import { rupees } from "@/lib/format";
import { foodIcon } from "@/components/customer/dyn/foodIcon";

// Item details: big photo, description, choices (sugar/spice…), quantity. Swipe left/right (or the arrows) for the
// next item in the same list. Adds to the same cart as everywhere else; payment is unchanged.
export default function ItemSheet({ list, start, t, noteLabel, withOptions, browse, pairs, onAdd, onAddPair, onClose }) {
  const [i, setI] = useState(start);
  const item = list[i];
  const [notes, setNotes] = useState([]);
  const [qty, setQty] = useState(1);
  useEffect(() => { setNotes(item?.spice ? ["Medium spicy"] : []); setQty(1); }, [item?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const x0 = useRef(null);
  if (!item) return null;
  const counter = item.counter_only || !(item.price > 0);
  const choices = withOptions && hasOptions(item.enCat, item.en, !!item.spice) ? optionsFor(item.enCat ?? item.category, item.en ?? item.name, !!item.spice) : [];
  const plain = choices.filter((n) => !SPICE_LEVELS.includes(n) && !(item.spice && n === "Less spicy"));
  const toggle = (n) => setNotes((cur) => cleanNotes(cur.includes(n) ? cur.filter((x) => x !== n) : [...cur, n], choices));
  const setSpice = (n) => setNotes((cur) => cleanNotes([...cur.filter((x) => !SPICE_LEVELS.includes(x) && x !== "Less spicy"), n], choices));
  const go = (d) => setI((v) => Math.max(0, Math.min(list.length - 1, v + d)));
  const goes = (pairs?.(item) || []).slice(0, 3);

  return (
    <Sheet title={item.name} onClose={onClose} closeLabel={t.close}>
      <div className="dyn-sheet" onTouchStart={(e) => { x0.current = e.touches[0].clientX; }}
        onTouchEnd={(e) => { if (x0.current === null) return; const dx = e.changedTouches[0].clientX - x0.current; x0.current = null; if (Math.abs(dx) > 60) go(dx < 0 ? 1 : -1); }}>
        <div key={item.id} className="dyn-sheet-photo">
          <span aria-hidden="true">{foodIcon(item)}</span>
          {item.photo_url && <img src={item.photo_url} alt={item.name} decoding="async" onError={(e) => { e.currentTarget.style.display = "none"; }} />}
          {list.length > 1 && <>
            <button type="button" className="dyn-nav prev" onClick={() => go(-1)} disabled={i === 0} aria-label={t.dyn.prev}>‹</button>
            <button type="button" className="dyn-nav next" onClick={() => go(1)} disabled={i === list.length - 1} aria-label={t.dyn.next}>›</button>
          </>}
        </div>
        <div className="dyn-sheet-head">
          <DietMark diet={item.diet} label={t.diet?.[item.diet]} />
          {!counter && <b className="dyn-price big">{rupees(item.price)}</b>}
          {item.spice && <span title={t.spiceLevel}>🌶</span>}
          {list.length > 1 && <small className="muted">{i + 1} / {list.length} · {t.dyn.swipe}</small>}
        </div>
        {item.description && <p className="muted" style={{ margin: "4px 0 10px" }}>{item.description}</p>}
        {!browse && !counter && item.spice && (
          <fieldset className="spice-pick">
            <legend>{t.spiceLevel}</legend>
            {SPICE_LEVELS.map((n, k) => (
              <label key={n} className={notes.includes(n) ? "on" : ""}>
                <input type="radio" name="spice" checked={notes.includes(n)} onChange={() => setSpice(n)} />
                <span aria-hidden="true">{"🌶".repeat(k + 1)}</span> {noteLabel(n)}
              </label>
            ))}
          </fieldset>
        )}
        {!browse && !counter && plain.length > 0 && (
          <>
            <p style={{ margin: "0 0 8px", fontWeight: 700 }}>{t.customise}</p>
            <div className="row" style={{ gap: 8, marginBottom: 14 }}>
              {plain.map((n) => <button key={n} type="button" className="note-chip" aria-pressed={notes.includes(n)} onClick={() => toggle(n)}>{noteLabel(n)}</button>)}
            </div>
          </>
        )}
        {!browse && goes.length > 0 && (
          <div className="dyn-goes">
            <p>{t.dyn.goesWith}</p>
            <div className="dyn-goes-row">
              {goes.map((g) => <button key={g.id} type="button" onClick={(e) => onAddPair(g, e.currentTarget)}><span aria-hidden="true">{g.photo_url ? "" : foodIcon(g)}</span>{g.name} · {rupees(g.price)} <b>+</b></button>)}
            </div>
          </div>
        )}
        {!browse && !counter && (
          <div className="dyn-sheet-foot">
            <div className="dyn-step big">
              <button type="button" onClick={() => setQty((q) => Math.max(1, q - 1))} aria-label={t.less}>−</button>
              <span className="dyn-qty">{qty}</span>
              <button type="button" onClick={() => setQty((q) => Math.min(20, q + 1))} aria-label={t.more}>+</button>
            </div>
            <button type="button" className="btn-red dyn-sheet-add" onClick={(e) => onAdd(item, notes, qty, e.currentTarget)}>{t.addToCart(rupees(qty * item.price))}</button>
          </div>
        )}
        {!browse && counter && <p className="muted">{t.counter}</p>}
      </div>
    </Sheet>
  );
}
