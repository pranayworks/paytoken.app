"use client";
import { useEffect, useState } from "react";
import { supabaseBrowser } from "@/lib/supabaseBrowser";
import { indiaToday } from "@/lib/format";

// Red numbers on the shop menu: things waiting for someone right now. Refreshed every 20 s and when the
// screen comes back. Each count only for pages this person can open; a missing table just gives no number.
export function useNavBadges(shop, keys) {
  const [b, setB] = useState({});
  const want = keys.join(",");
  useEffect(() => {
    if (!shop?.id) return;
    let stop = false, timer = null;
    const sb = supabaseBrowser();
    const has = (k) => want.split(",").includes(k);
    const count = async (q) => { try { const { count: n, error } = await q; return error ? 0 : n || 0; } catch { return 0; } };
    const load = async () => {
      if (document.hidden) { timer = setTimeout(load, 20000); return; }
      const today = indiaToday();
      const yd = new Date(`${today}T12:00:00Z`); yd.setUTCDate(yd.getUTCDate() - 1);
      const yesterday = yd.toISOString().slice(0, 10); // same two days as the Unhappy customers card
      const [kot, reservations, tables, stock, overview] = await Promise.all([
        has("kot") ? count(sb.from("orders").select("id", { count: "exact", head: true }).eq("shop_id", shop.id).eq("day", today).eq("status", "paid")) : 0,
        has("reservations") ? count(sb.from("table_reservations").select("id", { count: "exact", head: true }).eq("shop_id", shop.id).eq("status", "requested")) : 0,
        has("tables") ? count(sb.from("waiter_calls").select("id", { count: "exact", head: true }).eq("shop_id", shop.id).is("attended_at", null).gte("created_at", new Date(Date.now() - 30 * 60000).toISOString())) : 0,
        has("stock") ? sb.from("menu_items").select("stock, low_at").eq("shop_id", shop.id).not("stock", "is", null).limit(1000)
          .then(({ data, error }) => (error ? 0 : (data || []).filter((m) => m.stock <= (m.low_at ?? 2)).length), () => 0) : 0,
        has("overview") && ["owner", "manager"].includes(shop.role || "owner")
          ? sb.from("orders").select("id, shop_msgs").eq("shop_id", shop.id).eq("feedback", "down").in("day", [today, yesterday]).limit(50)
            .then(({ data, error }) => {
              if (error) return 0;
              let hidden = [];
              try { hidden = JSON.parse(localStorage.getItem(`pt_unhappy_hidden_${shop.id}`) || "[]"); } catch {}
              return (data || []).filter((o) => !hidden.includes(o.id) && !(Array.isArray(o.shop_msgs) ? o.shop_msgs : []).some((m) => m.key === "sorry")).length;
            }, () => 0)
          : 0,
      ]);
      if (stop) return;
      setB({ kot, reservations, tables, stock, overview });
      timer = setTimeout(load, 20000);
    };
    const onVis = () => { if (!document.hidden) { clearTimeout(timer); load(); } };
    const onPoke = () => { clearTimeout(timer); load(); };
    document.addEventListener("visibilitychange", onVis);
    window.addEventListener("pt-badges", onPoke); // other parts of the app can ask for a fresh count
    load();
    return () => { stop = true; clearTimeout(timer); document.removeEventListener("visibilitychange", onVis); window.removeEventListener("pt-badges", onPoke); };
  }, [shop?.id, shop?.role, want]); // eslint-disable-line react-hooks/exhaustive-deps
  return b;
}
