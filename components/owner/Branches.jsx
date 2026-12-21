"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { supabaseBrowser } from "@/lib/supabaseBrowser";
import { rupees } from "@/lib/format";

const todayIndia = () => new Date(Date.now() + 5.5 * 3600000).toISOString().slice(0, 10);
const change = (now, before) => (before > 0 ? Math.round(((now - before) / before) * 100) : null);
const PERIODS = [["today", "Today"], ["week", "Last 7 days"], ["month", "Last 30 days"]];

// For an owner (or manager) with 2 or more shops: every branch's sales side by side, best first.
export default function Branches() {
  const [rows, setRows] = useState(null);
  const [period, setPeriod] = useState("week");
  useEffect(() => {
    supabaseBrowser().rpc("my_branches_summary", { p_day: todayIndia() }).then(({ data, error }) => setRows(error ? [] : (data || []).filter((r) => !(r.name === "Deleted shop" && r.suspended))));
  }, []);
  if (!rows || rows.length < 2) return null;

  const sorted = [...rows].sort((a, b) => b[period].revenue - a[period].revenue);
  const max = Math.max(1, ...sorted.map((r) => r[period].revenue));
  const total = sorted.reduce((n, r) => n + r[period].revenue, 0);
  const orders = sorted.reduce((n, r) => n + r[period].orders, 0);
  return (
    <section className="card branches" aria-labelledby="branches-h">
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
        <h2 id="branches-h" style={{ fontSize: 20, margin: 0 }}>All your shops</h2>
        <div className="seg" role="group" aria-label="Period">
          {PERIODS.map(([k, l]) => <button key={k} type="button" aria-pressed={period === k} onClick={() => setPeriod(k)}>{l}</button>)}
        </div>
      </div>
      <p style={{ margin: 0 }}><b style={{ fontSize: 24 }}>{rupees(total)}</b> <span className="muted">from {orders} orders across {rows.length} shops</span></p>
      <div className="branch-bars">
        {sorted.map((r) => {
          const v = r[period];
          const pct = period === "today" ? change(r.today.revenue, r.yesterday.revenue) : null;
          return (
            <Link key={r.id} href={`/dashboard/${r.id}`} className="branch-row">
              <div className="branch-name"><b>{r.name}</b>{r.area ? <span className="muted"> · {r.area}</span> : null}{r.suspended ? <span className="muted"> · paused</span> : null}</div>
              <div className="branch-bar" aria-hidden="true"><span style={{ width: `${Math.max(2, (v.revenue / max) * 100)}%` }} /></div>
              <div className="branch-num">
                <b>{rupees(v.revenue)}</b> <span className="muted">· {v.orders} orders{v.orders ? ` · avg ${rupees(Math.round(v.revenue / v.orders))}` : ""}</span>
                {pct != null && <span className={pct >= 0 ? "up" : "down"}> {pct >= 0 ? "▲" : "▼"} {Math.abs(pct)}% vs yesterday</span>}
                {r.top_item && <div className="muted" style={{ fontSize: 13 }}>Best seller (30 days): {r.top_item}</div>}
              </div>
            </Link>
          );
        })}
      </div>
    </section>
  );
}
