"use client";
import { useEffect, useState } from "react";
import { supabaseBrowser } from "@/lib/supabaseBrowser";
import { rupees } from "@/lib/format";

// Owner picks up to 6 bestsellers for "Tea QR" cards: scan → pay → token, for customers who want just one thing.
export default function QuickCards({ shop }) {
  const [items, setItems] = useState(null);
  const [pick, setPick] = useState([]);
  useEffect(() => {
    supabaseBrowser().from("menu_items").select("id, name, price, available, counter_only").eq("shop_id", shop.id).order("sort_order")
      .then(({ data }) => { const ok = (data || []).filter((m) => m.available && !m.counter_only && m.price > 0); setItems(ok); setPick(ok.slice(0, 4).map((m) => m.id)); });
  }, [shop.id]);
  if (!items?.length) return null;
  const toggle = (id) => setPick((p) => (p.includes(id) ? p.filter((x) => x !== id) : p.length >= 6 ? p : [...p, id]));
  return (
    <div className="card" style={{ display: "grid", gap: 10, marginTop: 14 }}>
      <strong>⚡ Quick-pay QR cards (2 steps: scan → pay)</strong>
      <span className="muted" style={{ fontSize: 14 }}>One QR per item. Customers who want just a tea scan it, pay in their UPI app and get the token. Stick them next to the main poster. Pick up to 6.</span>
      <div className="row" style={{ gap: 8, flexWrap: "wrap" }}>
        {items.map((m) => (
          <label key={m.id} className={`chip${pick.includes(m.id) ? " on" : ""}`} style={{ cursor: "pointer" }}>
            <input type="checkbox" checked={pick.includes(m.id)} onChange={() => toggle(m.id)} style={{ marginRight: 6 }} />{m.name} · {rupees(m.price)}
          </label>
        ))}
      </div>
      <a className={`btn btn-red${pick.length ? "" : " disabled"}`} href={pick.length ? `/poster/${shop.id}/quick?items=${pick.join(",")}` : undefined} target="_blank" rel="noreferrer">🖨️ Print {pick.length} quick-pay cards (A4)</a>
    </div>
  );
}
