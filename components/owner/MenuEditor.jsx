"use client";
import { useCallback, useEffect, useMemo, useState } from "react";
import { supabaseBrowser } from "@/lib/supabaseBrowser";
import { BUSINESS_TYPES } from "@/lib/businessTypes";
import MenuRow from "@/components/owner/MenuRow";
import DietQuickMark from "@/components/owner/DietQuickMark";
import MenuFilters from "@/components/owner/MenuFilters";
import CategoryPick from "@/components/owner/CategoryPick";
import BulkAdd from "@/components/owner/BulkAdd";
import SortCategories from "@/components/owner/SortCategories";
import { guessCategory } from "@/lib/guessCategory";
import { hasFeature } from "@/lib/features";
import { useTr } from "@/components/owner/OwnerShell";

export default function MenuEditor({ shop, onShopChange }) {
  const tr = useTr();
  const [items, setItems] = useState(null);
  const [form, setForm] = useState({ name: "", category: "Tea", price: "", diet: "" });
  const [catPicked, setCatPicked] = useState(false); // the owner chose a category: stop guessing from the name
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(""); // "" | "saving" | "ok"
  const [q, setQ] = useState("");
  // Categories already on the menu, for the dropdown when adding or editing an item.
  const cats = useMemo(() => [...new Set((items || []).map((i) => (i.category || "").trim()).filter(Boolean))].sort((a, b) => a.localeCompare(b)), [items]);
  const shown = useMemo(() => {
    const k = q.trim().toLowerCase();
    return k ? (items || []).filter((i) => `${i.name} ${i.category} ${i.price}`.toLowerCase().includes(k)) : items || [];
  }, [items, q]);
  const count = (f) => (items || []).filter(f).length;
  // Start the "Add item" category on one the menu already has.
  useEffect(() => { if (cats.length && !cats.includes(form.category) && form.category === "Tea") setForm((f) => ({ ...f, category: cats[0] })); }, [cats]); // eslint-disable-line react-hooks/exhaustive-deps
  const sb = supabaseBrowser();

  const load = useCallback(async () => {
    const { data } = await supabaseBrowser().from("menu_items").select("*").eq("shop_id", shop.id).order("sort_order").order("name");
    setItems(data || []);
  }, [shop.id]);
  useEffect(() => { load(); }, [load]);

  const run = async (promise) => {
    setSaved("saving");
    const { error: err } = await promise;
    setError(err ? err.message : "");
    setSaved(err ? "" : "ok");
    await load();
  };
  // Every change already saves by itself; this button re-checks with the server and says so plainly.
  const saveAll = async () => { setSaved("saving"); setError(""); await load(); setSaved("ok"); };

  const addStarter = () =>
    run(sb.from("menu_items").insert((BUSINESS_TYPES[shop.business_type] || BUSINESS_TYPES.tea).menu.map(([name, category, price, counterOnly], i) => ({
      shop_id: shop.id, name, category, price, counter_only: !!counterOnly, sort_order: i,
    }))));

  const add = (e) => {
    e.preventDefault();
    // Same name twice is usually a double tap; ask before adding a second copy.
    const dup = (items || []).some((i) => i.name.trim().toLowerCase() === form.name.trim().toLowerCase());
    if (dup && !window.confirm(tr("{name} is already on the menu. Add it again?", { name: form.name.trim() }))) return;
    run(sb.from("menu_items").insert({
      shop_id: shop.id, name: form.name.trim(), category: form.category.trim() || "Other",
      price: Math.max(0, parseInt(form.price, 10) || 0), sort_order: items?.length || 0,
      ...(form.diet ? { diet: form.diet } : {}),
    }));
    setForm({ ...form, name: "", price: "" });
    setCatPicked(false);
  };


  return (
    <div style={{ display: "grid", gap: 16 }}>
      <p className="ad-muted" style={{ margin: 0 }}>{tr("Changes show on the customer menu at once.")} {tr("Add a food photo to each dish (tap \"+ Photo\": camera or gallery). Mark each dish veg or non-veg so customers can filter; tick \"Ask spice level\" for biryani and curries.")}{hasFeature(shop, "stock") ? tr(" Set today's stock and the item goes sold out by itself when it runs out.") : ""}</p>
      {error && <p className="err">{error}</p>}
      {items?.length === 0 && (
        <div className="card">
          <p style={{ marginTop: 0 }}>No items yet. Start with a sample {(BUSINESS_TYPES[shop.business_type] || BUSINESS_TYPES.tea).label.toLowerCase()} menu and edit the prices, or add items one by one.</p>
          {(BUSINESS_TYPES[shop.business_type] || BUSINESS_TYPES.tea).menu.length > 0 && (
            <button className="btn-red" onClick={addStarter}>Add sample {(BUSINESS_TYPES[shop.business_type] || BUSINESS_TYPES.tea).label.toLowerCase()} menu</button>
          )}
        </div>
      )}
      {items?.length > 0 && <DietQuickMark items={items} onSaved={load} />}
      {items?.length > 0 && shop.role !== "kitchen" && <MenuFilters shop={shop} items={items} onShopChange={onShopChange} onItemsChange={load} />}
      {items?.length > 0 && (
        <div className="card" style={{ display: "grid", gap: 10 }}>
          <div className="row" style={{ gap: 8, flexWrap: "wrap", fontSize: 14 }}>
            <span className="menu-count"><b>{items.length}</b> {tr("items")}</span>
            <span className="menu-count">✓ <b>{count((i) => i.available)}</b> {tr("available")}</span>
            <span className="menu-count">🚫 <b>{count((i) => !i.available)}</b> {tr("sold out")}</span>
            <span className="menu-count">🏪 <b>{count((i) => i.counter_only)}</b> {tr("counter only")}</span>
            <span className="menu-count">📂 <b>{cats.length}</b> {tr("categories")}</span>
          </div>
          <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder={tr("🔍 Search menu (name, category or price)")} aria-label={tr("Search menu")} style={{ width: "100%" }} />
          {q.trim() && <div className="muted" style={{ fontSize: 13 }}>{tr("{n} of {total} items", { n: shown.length, total: items.length })}</div>}
        </div>
      )}
      {items?.length > 0 && shown.length === 0 && <p className="muted" style={{ margin: 0 }}>{tr("No items match \"{q}\".", { q: q.trim() })}</p>}
      {shown.length > 0 && (
        <div className="card" style={{ padding: 0 }}>
          {shown.map((it) => <MenuRow key={it.id} item={it} cats={cats} shopId={shop.id} onChanged={load} stock={hasFeature(shop, "stock")} onSave={(patch) => run(sb.from("menu_items").update(patch).eq("id", it.id))}
            onDelete={() => run(sb.from("menu_items").delete().eq("id", it.id))} />)}
        </div>
      )}
      {items?.length > 0 && (
        <div className="row" style={{ justifyContent: "space-between", alignItems: "center", gap: 10 }}>
          <span className="muted" style={{ fontSize: 14 }} role="status">
            {saved === "saving" ? tr("Saving…") : saved === "ok" ? tr("✓ All changes saved. Customers see them within a few seconds.") : tr("Changes save by themselves.")}
          </span>
          <button type="button" className="btn-ok" onClick={saveAll} disabled={saved === "saving"}>{tr("💾 Save menu")}</button>
        </div>
      )}
      <SortCategories items={items} cats={cats} onDone={load} />
      <BulkAdd shop={shop} sortFrom={items?.length || 0} cats={cats} onDone={load} />
      <form onSubmit={add} className="card row">
        <input placeholder={tr("Item name")} required value={form.name} onChange={(e) => { const name = e.target.value; const g = catPicked ? "" : guessCategory(name, cats); setForm({ ...form, name, ...(g ? { category: g } : {}) }); }} style={{ flex: "2 1 180px" }} />
        <CategoryPick key={cats.join("|")} cats={cats} value={form.category} onChange={(v) => { setCatPicked(true); setForm({ ...form, category: v }); }} style={{ flex: "1 1 140px" }} />
        <input placeholder={tr("Price ₹")} inputMode="numeric" value={form.price} onChange={(e) => setForm({ ...form, price: e.target.value })} style={{ flex: "1 1 90px" }} />
        <select value={form.diet} onChange={(e) => setForm({ ...form, diet: e.target.value })} aria-label="Veg or non-veg" style={{ flex: "1 1 110px" }}>
          <option value="">{tr("Veg / non-veg?")}</option><option value="veg">{tr("Veg")}</option><option value="nonveg">{tr("Non-veg")}</option><option value="egg">{tr("Egg")}</option>
        </select>
        <button className="btn-red" style={{ flex: "1 1 110px" }}>{tr("Add item")}</button>
      </form>
    </div>
  );
}
