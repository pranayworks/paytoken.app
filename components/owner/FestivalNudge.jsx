"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { supabaseBrowser } from "@/lib/supabaseBrowser";
import { useTr } from "@/components/owner/OwnerShell";
import { upcomingFestivals } from "@/lib/offers";
import { indiaToday } from "@/lib/format";

// Overview: "🪁 Sankranti is in 5 days. Create an offer?" (owner/manager), until the shop has an offer for it.
export default function FestivalNudge({ shop }) {
  const tr = useTr();
  const [fest, setFest] = useState(null);
  const boss = ["owner", "manager"].includes(shop.role || "owner");
  useEffect(() => {
    if (!boss) return;
    const next = upcomingFestivals(indiaToday(), 7)[0];
    if (!next) return;
    let hide = false;
    try { hide = localStorage.getItem(`pt_fest_hide_${shop.id}_${next.day}`) === "1"; } catch {}
    if (hide) return;
    (async () => {
      const t = (await supabaseBrowser().auth.getSession()).data.session?.access_token || "";
      const r = await fetch(`/api/shops/${shop.id}/offers`, { headers: { Authorization: `Bearer ${t}` } }).catch(() => null);
      const j = r?.ok ? await r.json() : null;
      if (!j?.ready) return;
      const end = new Date(`${next.day}T23:59:00+05:30`).getTime();
      const covered = (j.offers || []).some((o) => o.active && (o.theme === next.key || (new Date(o.ends_at).getTime() >= end - 86400000 && (!o.starts_at || new Date(o.starts_at).getTime() <= end))));
      if (!covered) setFest(next);
    })();
  }, [boss, shop.id]);
  if (!fest) return null;
  return (
    <div className="fest-nudge" role="status">
      <span className="fest-emoji" aria-hidden="true">{fest.emoji}</span>
      <div><b>{fest.inDays === 0 ? tr("{f} is today!", { f: tr(fest.name) }) : fest.inDays === 1 ? tr("{f} is tomorrow!", { f: tr(fest.name) }) : tr("{f} is in {n} days.", { f: tr(fest.name), n: fest.inDays })}</b>
        <span>{tr("Festivals are your busiest days. Create an offer so customers see it on your menu.")}</span></div>
      <Link className="btn btn-red" href={`/dashboard/${shop.id}/settings#offers`}>🎉 {tr("Create offer")}</Link>
      <button type="button" className="fest-x" aria-label={tr("Remove")} onClick={() => { try { localStorage.setItem(`pt_fest_hide_${shop.id}_${fest.day}`, "1"); } catch {} setFest(null); }}>✕</button>
    </div>
  );
}
