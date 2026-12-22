"use client";
import { useMemo, useState } from "react";
import { Plus, Trash2, Check } from "lucide-react";
import { supabaseBrowser } from "@/lib/supabaseBrowser";
import { useTr } from "@/components/owner/OwnerShell";

const MAX = 12;
const IDEAS = ["⭐ Bestseller", "🌿 Jain", "🔥 Spicy", "🍱 Combos", "🆕 New", "💪 Healthy", "🧒 Kids"];
const slug = (s) => String(s).toLowerCase().replace(/[^a-z0-9\u0C00-\u0C7F\u0900-\u097F]+/g, "-").replace(/^-|-$/g, "").slice(0, 30) || `f${Date.now().toString(36)}`;

// The owner's own menu filters ("Bestseller", "Jain", "Combos"…). Customers see them as buttons above the menu
// and tap one to see only those dishes. The owner makes a filter, then ticks which dishes it shows.
export default function MenuFilters({ shop, items, onShopChange, onItemsChange }) {
  const tr = useTr();
  const filters = Array.isArray(shop.menu_filters) ? shop.menu_filters : [];
  const [name, setName] = useState("");
  const [editing, setEditing] = useState("");
  const [pick, setPick] = useState(new Set());
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const counts = useMemo(() => Object.fromEntries(filters.map((f) => [f.id, (items || []).filter((i) => (i.tags || []).includes(f.id)).length])), [filters, items]);
  const hasCustom = "menu_filters" in shop; // database update 036
  const hasSwitches = "show_diet_filter" in shop; // database update 039
  const [sw, setSw] = useState({ show_diet_filter: shop.show_diet_filter === true, show_cat_filter: shop.show_cat_filter !== false });
  const flip = async (col, val) => {
    setSw((v) => ({ ...v, [col]: val })); // the switch moves straight away
    const { error } = await supabaseBrowser().from("shops").update({ [col]: val }).eq("id", shop.id);
    if (error) { setSw((v) => ({ ...v, [col]: !val })); setMsg(tr("Could not save. Please try again.")); } else { setMsg(""); onShopChange?.(); }
  };

  const saveFilters = async (next) => {
    setBusy(true);
    const { error } = await supabaseBrowser().from("shops").update({ menu_filters: next }).eq("id", shop.id);
    setBusy(false);
    if (error) { setMsg(tr("Could not save. Please try again.")); return false; }
    setMsg(""); onShopChange?.(); return true;
  };
  const add = async (label) => {
    const l = String(label || "").trim().slice(0, 24);
    if (!l) return;
    if (filters.length >= MAX) return setMsg(tr("Up to {n} filters.", { n: MAX }));
    if (filters.some((f) => f.label.toLowerCase() === l.toLowerCase())) return setMsg(tr("You already have this filter."));
    let id = slug(l); while (filters.some((f) => f.id === id)) id += "x";
    if (await saveFilters([...filters, { id, label: l }])) { setName(""); open({ id }); }
  };
  const remove = async (f) => {
    if (!window.confirm(tr("Delete the filter \"{name}\"? Dishes stay on the menu.", { name: f.label }))) return;
    if (await saveFilters(filters.filter((x) => x.id !== f.id))) {
      const tagged = (items || []).filter((i) => (i.tags || []).includes(f.id));
      for (const i of tagged) await supabaseBrowser().from("menu_items").update({ tags: i.tags.filter((t) => t !== f.id) }).eq("id", i.id);
      if (editing === f.id) setEditing("");
      onItemsChange?.();
    }
  };
  const open = (f) => { setEditing(f.id); setPick(new Set((items || []).filter((i) => (i.tags || []).includes(f.id)).map((i) => i.id))); };
  const saveDishes = async () => {
    setBusy(true);
    let failed = false;
    for (const i of items || []) {
      const has = (i.tags || []).includes(editing), want = pick.has(i.id);
      if (has === want) continue;
      const tags = want ? [...(i.tags || []), editing] : (i.tags || []).filter((t) => t !== editing);
      const { error } = await supabaseBrowser().from("menu_items").update({ tags }).eq("id", i.id);
      if (error) failed = true;
    }
    setBusy(false);
    if (failed) return setMsg(tr("Some dishes could not be saved. Please try again."));
    setEditing(""); onItemsChange?.();
  };
  const cur = filters.find((f) => f.id === editing);

  return (
    <section className="card owner-mf" aria-labelledby="mf-h" style={{ display: "grid", gap: 10 }}>
      <strong id="mf-h">🏷️ {tr("Your menu filters")}</strong>
      <span className="muted" style={{ fontSize: 14 }}>{tr("Customers see only the filter buttons you turn on here.")}</span>
      {hasSwitches ? (
        <div style={{ display: "grid", gap: 6 }}>
          <label className="row" style={{ gap: 8 }}><input type="checkbox" style={{ width: 20, minHeight: 20 }} checked={sw.show_diet_filter} onChange={(e) => flip("show_diet_filter", e.target.checked)} /> {tr("Show Veg / Non-veg buttons")}</label>
          <label className="row" style={{ gap: 8 }}><input type="checkbox" style={{ width: 20, minHeight: 20 }} checked={sw.show_cat_filter} onChange={(e) => flip("show_cat_filter", e.target.checked)} /> {tr("Show category buttons (Tea, Snacks…)")}</label>
        </div>
      ) : <p className="ad-notice tone-warn" style={{ margin: 0 }}>{tr("Ask Paytoken to run database update 039 to choose which filters customers see.")}</p>}
      {!hasCustom && <p className="ad-notice tone-warn" style={{ margin: 0 }}>{tr("Ask Paytoken to run database update 036 to add your own filters (Bestseller, Jain…).")}</p>}
      {hasCustom && <span className="muted" style={{ fontSize: 14 }}>{tr("Make your own buttons for customers, like Bestseller, Jain or Combos. They tap one to see only those dishes.")}</span>}
      {filters.length > 0 && (
        <div className="mf-list">
          {filters.map((f) => (
            <div key={f.id} className={`mf-chip${editing === f.id ? " on" : ""}`}>
              <button type="button" onClick={() => (editing === f.id ? setEditing("") : open(f))}>{f.label} <span className="muted">· {counts[f.id] || 0}</span></button>
              <button type="button" className="mf-del" aria-label={tr("Delete {name}", { name: f.label })} onClick={() => remove(f)}><Trash2 size={14} /></button>
            </div>
          ))}
        </div>
      )}
      {cur && (
        <div className="mf-pick">
          <b>{tr("Tick the dishes for \"{name}\"", { name: cur.label })}</b>
          <div className="mf-items">
            {(items || []).map((i) => (
              <label key={i.id} className="mf-item"><input type="checkbox" checked={pick.has(i.id)} onChange={(e) => { const n = new Set(pick); e.target.checked ? n.add(i.id) : n.delete(i.id); setPick(n); }} /> {i.name}</label>
            ))}
          </div>
          <div className="row" style={{ gap: 8 }}>
            <button type="button" className="btn btn-red" disabled={busy} onClick={saveDishes}><Check size={16} /> {busy ? tr("Saving…") : tr("Save dishes")}</button>
            <button type="button" className="btn" onClick={() => setEditing("")}>{tr("Cancel")}</button>
          </div>
        </div>
      )}
      {hasCustom && filters.length < MAX && (
        <form className="row" style={{ gap: 8 }} onSubmit={(e) => { e.preventDefault(); add(name); }}>
          <input value={name} maxLength={24} onChange={(e) => setName(e.target.value)} placeholder={tr("New filter, e.g. Bestseller")} aria-label={tr("New filter name")} style={{ flex: "1 1 200px" }} />
          <button className="btn btn-red" disabled={busy || !name.trim()}><Plus size={16} /> {tr("Add filter")}</button>
        </form>
      )}
      {hasCustom && filters.length === 0 && (
        <div className="row" style={{ gap: 6 }}>
          <span className="muted" style={{ fontSize: 13 }}>{tr("Ideas:")}</span>
          {IDEAS.map((x) => <button key={x} type="button" className="btn-soft" style={{ minHeight: 34, fontSize: 13, padding: "0 10px" }} onClick={() => add(x)}>{x}</button>)}
        </div>
      )}
      {msg && <p className="err" role="alert" style={{ margin: 0 }}>{msg}</p>}
    </section>
  );
}
