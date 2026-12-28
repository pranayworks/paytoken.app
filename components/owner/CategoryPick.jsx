"use client";
import { useState } from "react";
import { useTr } from "@/components/owner/OwnerShell";

const NEW = "__new__";

// Category for a menu item: a dropdown of the categories already on the menu, plus "New category" to type one.
export default function CategoryPick({ value, onChange, cats = [], style }) {
  const tr = useTr();
  const known = cats.includes(value);
  const [typing, setTyping] = useState(!known && !!value && cats.length > 0 ? true : cats.length === 0);
  // A name the shop typed (or one we suggested) that isn't in the list yet is shown in the text box too.
  if (typing || (!known && !!value)) {
    return (
      <span className="row" style={{ gap: 6, flexWrap: "nowrap", ...style }}>
        <input placeholder={tr("New category")} value={value} maxLength={40} onChange={(e) => onChange(e.target.value)} autoFocus={cats.length > 0} style={{ flex: 1, minWidth: 0 }} />
        {cats.length > 0 && <button type="button" className="btn-soft" onClick={() => { setTyping(false); onChange(cats[0]); }} aria-label={tr("Pick from list")}>▾</button>}
      </span>
    );
  }
  return (
    <select value={known ? value : ""} onChange={(e) => (e.target.value === NEW ? (setTyping(true), onChange("")) : onChange(e.target.value))} aria-label={tr("Category")} style={style}>
      {!known && <option value="" disabled>{tr("Category")}</option>}
      {cats.map((c) => <option key={c} value={c}>{tr(c)}</option>)}
      <option value={NEW}>{tr("➕ New category…")}</option>
    </select>
  );
}
