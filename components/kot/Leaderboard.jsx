"use client";
import { useEffect, useState } from "react";
import { supabaseBrowser } from "@/lib/supabaseBrowser";
import { rupees } from "@/lib/format";
import { useTr } from "@/components/owner/OwnerShell";

// "🏆 Today's stars" on Live orders: who served the most today, and the tips they earned. Refreshes every minute.
export default function Leaderboard({ shopId }) {
  const tr = useTr();
  const [rows, setRows] = useState([]);
  useEffect(() => {
    let stop = false;
    const load = async () => {
      const { data } = await supabaseBrowser().auth.getSession();
      const r = await fetch(`/api/shops/${shopId}/leaderboard`, { headers: { Authorization: `Bearer ${data.session?.access_token || ""}` }, cache: "no-store" }).catch(() => null);
      const j = r?.ok ? await r.json().catch(() => null) : null;
      if (!stop && j) setRows(j.rows || []);
    };
    load();
    const id = setInterval(load, 60000);
    return () => { stop = true; clearInterval(id); };
  }, [shopId]);
  if (!rows.length) return null;
  const medal = ["🥇", "🥈", "🥉"];
  return (
    <details className="kot-stars">
      <summary>🏆 {tr("Today's stars")}: {medal[0]} {rows[0].name} · {tr("{n} served", { n: rows[0].served })}</summary>
      <ol>
        {rows.map((r, i) => (
          <li key={`${r.name}-${i}`}><span>{medal[i] || `${i + 1}.`} {r.name}</span><span>{tr("{n} served", { n: r.served })}{r.tips > 0 ? ` · 💚 ${rupees(r.tips)}` : ""}</span></li>
        ))}
      </ol>
    </details>
  );
}
