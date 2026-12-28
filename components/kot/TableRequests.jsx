"use client";
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { supabaseBrowser } from "@/lib/supabaseBrowser";
import { hasFeature } from "@/lib/features";
import { useTr } from "@/components/owner/OwnerShell";

// On the live orders screen: "🔔 2 new table requests" when customers asked for a table from the menu.
export default function TableRequests({ shop }) {
  const tr = useTr();
  const [n, setN] = useState(0);
  const on = hasFeature(shop, "tables") && Number(shop.table_count || 0) > 0 && ["owner", "manager", "cashier", "waiter"].includes(shop.role || "owner");
  const load = useCallback(async () => {
    const { count, error } = await supabaseBrowser().from("table_reservations").select("id", { count: "exact", head: true })
      .eq("shop_id", shop.id).eq("status", "requested").gte("reserve_at", new Date(Date.now() - 3600000).toISOString());
    if (!error) setN(count || 0);
  }, [shop.id]);
  useEffect(() => {
    if (!on) return;
    load();
    const sb = supabaseBrowser();
    const ch = sb.channel(`table-req-${shop.id}`).on("postgres_changes", { event: "*", schema: "public", table: "table_reservations", filter: `shop_id=eq.${shop.id}` }, load).subscribe();
    const iv = setInterval(load, 60000);
    return () => { sb.removeChannel(ch); clearInterval(iv); };
  }, [on, shop.id, load]);
  if (!on || !n) return null;
  return (
    <Link href={`/dashboard/${shop.id}/reservations`} className="table-req-bar" role="status">
      🔔 {n === 1 ? tr("1 new table request") : tr("{n} new table requests", { n })} · <u>{tr("Confirm or decline")}</u>
    </Link>
  );
}
