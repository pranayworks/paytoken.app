"use client";
import { useCallback, useEffect, useState } from "react";
import { supabaseBrowser } from "@/lib/supabaseBrowser";
import { BUSINESS_TYPES } from "@/lib/businessTypes";
import MenuRow from "@/components/owner/MenuRow";
import DietQuickMark from "@/components/owner/DietQuickMark";
import MenuFilters from "@/components/owner/MenuFilters";
import { hasFeature } from "@/lib/features";
import { useTr } from "@/components/owner/OwnerShell";

export default function MenuEditor({ shop, onShopChange }) {
  const tr = useTr();
  const [items, setItems] = useState(null);
  const [form, setForm] = useState({ name: "", category: "Tea", price: "", diet: "" });
  const [error, setError] = useState("");
  const sb = supabaseBrowser();

  const load = useCallback(async () => {
    const { data } = await supabaseBrowser().from("menu_items").select("*").eq("shop_id", shop.id).order("sort_order").order("name");
    setItems(data || []);
  }, [shop.id]);
  useEffect(() => { load(); }, [load]);

  const run = async (promise) => {
    const { error: err } = await promise;
    setError(err ? err.message : "");
    load();
  };

  const addStarter = () =>
    run(sb.from("menu_items").insert((BUSINESS_TYPES[shop.business_type] || BUSINESS_TYPES.tea).menu.map(([name, category, price, counterOnly], i) => ({
      shop_id: shop.id, name, category, price, counter_only: !!counterOnly, sort_order: i,
    }))));

  const add = (e) => {
    e.preventDefault();
    run(sb.from("menu_items").insert({
      shop_id: shop.id, name: form.name.trim(), category: form.category.trim() || "Other",
      price: Math.max(0, parseInt(form.price, 10) || 0), sort_order: items?.length || 0,
      ...(form.diet ? { diet: form.diet } : {}),
    }));
    setForm({ ...form, name: "", price: "" });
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
        <div className="card" style={{ padding: 0 }}>
          {items.map((it) => <MenuRow key={it.id} item={it} shopId={shop.id} onChanged={load} stock={hasFeature(shop, "stock")} onSave={(patch) => run(sb.from("menu_items").update(patch).eq("id", it.id))}
            onDelete={() => run(sb.from("menu_items").delete().eq("id", it.id))} />)}
        </div>
      )}
      <form onSubmit={add} className="card row">
        <input placeholder={tr("Item name")} required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} style={{ flex: "2 1 180px" }} />
        <input placeholder={tr("Category")} value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })} style={{ flex: "1 1 120px" }} />
        <input placeholder={tr("Price ₹")} inputMode="numeric" value={form.price} onChange={(e) => setForm({ ...form, price: e.target.value })} style={{ flex: "1 1 90px" }} />
        <select value={form.diet} onChange={(e) => setForm({ ...form, diet: e.target.value })} aria-label="Veg or non-veg" style={{ flex: "1 1 110px" }}>
          <option value="">{tr("Veg / non-veg?")}</option><option value="veg">{tr("Veg")}</option><option value="nonveg">{tr("Non-veg")}</option><option value="egg">{tr("Egg")}</option>
        </select>
        <button className="btn-red" style={{ flex: "1 1 110px" }}>{tr("Add item")}</button>
      </form>
    </div>
  );
}
