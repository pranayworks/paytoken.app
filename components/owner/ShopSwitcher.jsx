"use client";
import { useEffect, useState } from "react";
import { supabaseBrowser } from "@/lib/supabaseBrowser";
import { PAGES } from "@/lib/ownerText";

// For an owner or staff member with 2 or more shops: switch shop in one tap, staying on the same page
// (Live orders → the other shop's Live orders). With one shop, it shows just the name.
export default function ShopSwitcher({ shop, page, label }) {
  const [shops, setShops] = useState([]);
  useEffect(() => {
    if (shop.is_demo) return;
    let off = false;
    supabaseBrowser().from("shops").select("id, name, area, suspended").order("created_at")
      .then(({ data }) => { if (!off) setShops((data || []).filter((s) => !(s.name === "Deleted shop" && s.suspended))); });
    return () => { off = true; };
  }, [shop.id, shop.is_demo]);
  if (shops.length < 2) return <small>{shop.name}</small>;
  const go = (id) => {
    if (!id || id === shop.id) return;
    const rest = PAGES.find((p) => p[0] === page)?.[1] || "";
    window.location.href = `/dashboard/${id}${rest}`;
  };
  return (
    <label className="shop-switch">
      <span className="sr-only">{label}</span>
      <select value={shop.id} onChange={(e) => go(e.target.value)} aria-label={label}>
        {shops.map((s) => <option key={s.id} value={s.id}>{s.name}{s.area ? ` · ${s.area}` : ""}</option>)}
      </select>
    </label>
  );
}
