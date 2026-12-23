"use client";
import { useCallback, useEffect, useState } from "react";
import { supabaseBrowser } from "@/lib/supabaseBrowser";
import { useTr } from "@/components/owner/OwnerShell";

// Rush-hour shortcut on the KOT screen: tap an item to mark it sold out (it disappears
// from the customer menu at once); tap again to bring it back.
export default function SoldOutPanel({ shopId }) {
  const tr = useTr();
  const [items, setItems] = useState(null);
  const [open, setOpen] = useState(false);

  const load = useCallback(async () => {
    const { data } = await supabaseBrowser().from("menu_items").select("id, name, available, counter_only").eq("shop_id", shopId).order("sort_order").order("name");
    setItems((data || []).filter((i) => !i.counter_only));
  }, [shopId]);
  useEffect(() => { if (open) load(); }, [open, load]);

  const toggle = async (item) => {
    setItems((xs) => xs.map((x) => (x.id === item.id ? { ...x, available: !x.available } : x)));
    const { data: saved, error: e1 } = await supabaseBrowser().from("menu_items").update({ available: !item.available }).eq("id", item.id).select("id");
    const error = e1 || (!saved?.length ? { message: "not allowed" } : null); // nothing saved = no permission
    if (error) load();
  };
  const out = (items || []).filter((i) => !i.available).length;

  return (
    <div className="card" style={{ marginBottom: 14 }}>
      <button type="button" className="btn-soft" onClick={() => setOpen((o) => !o)} aria-expanded={open} style={{ width: "100%", justifyContent: "space-between", display: "flex", alignItems: "center" }}>
        <span>🚫 {tr("Sold out? Tap here")}{out ? ` · ${tr("{n} hidden", { n: out })}` : ""}</span><span aria-hidden="true">{open ? "▲" : "▼"}</span>
      </button>
      {open && (
        <div style={{ marginTop: 12 }}>
          <p className="muted" style={{ margin: "0 0 8px", fontSize: 14 }}>{tr("Tap an item to hide it from customers. Tap again when it's back.")}</p>
          <div className="row" style={{ gap: 8 }}>
            {(items || []).map((i) => (
              <button key={i.id} type="button" className={`stock-chip${i.available ? "" : " out"}`} aria-pressed={!i.available} onClick={() => toggle(i)}>
                {i.available ? "✓" : "🚫"} {i.name}
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
