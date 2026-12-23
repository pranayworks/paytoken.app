"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { useTr } from "@/components/owner/OwnerShell";
import { hasFeature } from "@/lib/features";
import { stockApi } from "@/components/owner/useStockApi";

// Shown when the owner or staff open the dashboard: "Good morning! Enter today's stock" (until it's entered),
// and "Running low: Marlboro 2 left" whenever something is about to run out.
export default function StockReminder({ shop }) {
  const tr = useTr();
  const [d, setD] = useState(null);
  useEffect(() => {
    if (!hasFeature(shop, "stock")) return;
    stockApi(shop.id).then((r) => !r.error && !r.needs045 && setD(r));
  }, [shop]);
  if (!d) return null;
  const tracked = d.items.filter((i) => i.stock !== null && i.stock !== undefined).length;
  const needEntry = tracked > 0 && !d.entered;
  if (!needEntry && !d.low?.length) return null;
  return (
    <Link href={`/dashboard/${shop.id}/stock`} className={needEntry ? "stock-remind" : "stock-low"} style={{ display: "block", textDecoration: "none", marginBottom: 12 }}>
      {needEntry && <div>☀️ <b>{tr("Good morning! Enter today's stock.")}</b> {tr("Tap here.")}</div>}
      {d.low?.length > 0 && <div style={{ marginTop: needEntry ? 6 : 0 }}>📦 <b>{tr("Running low:")}</b> {d.low.slice(0, 5).map((l) => `${l.name} (${l.stock === 0 ? tr("finished") : tr("{n} left", { n: l.stock })})`).join(", ")}{d.low.length > 5 ? " …" : ""}</div>}
    </Link>
  );
}
