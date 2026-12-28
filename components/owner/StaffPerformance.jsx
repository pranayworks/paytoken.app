"use client";
import { Fragment, useCallback, useEffect, useState } from "react";
import { useTr } from "@/components/owner/OwnerShell";
import { supabaseBrowser } from "@/lib/supabaseBrowser";
import { rupees } from "@/lib/format";

const ROLE = { owner: "Owner", manager: "Manager", cashier: "Cashier", waiter: "Waiter", kitchen: "Kitchen" };
const hm = (m) => (m >= 60 ? `${Math.floor(m / 60)}h ${m % 60}m` : `${m}m`);
const clock = (t) => new Date(t).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit", timeZone: "Asia/Kolkata" });
const india = (n = 0) => new Date(Date.now() + 5.5 * 3600000 - n * 86400000).toISOString().slice(0, 10);

// Owner / manager: who served how many orders, sales handed over, average time to "Ready", and hours on duty.
export default function StaffPerformance({ shop }) {
  const tr = useTr();
  const [range, setRange] = useState("today");
  const [d, setD] = useState(null);
  const [err, setErr] = useState("");
  const [open, setOpen] = useState("");

  const load = useCallback(async () => {
    setD(null); setErr("");
    const q = range === "today" ? `day=${india(0)}&days=1` : range === "yesterday" ? `day=${india(1)}&days=1` : `day=${india(0)}&days=7`;
    const { data } = await supabaseBrowser().auth.getSession();
    const r = await fetch(`/api/shops/${shop.id}/staff-performance?${q}`, { headers: { Authorization: `Bearer ${data.session?.access_token || ""}` } }).catch(() => null);
    const j = r ? await r.json().catch(() => ({})) : {};
    if (!r || !r.ok) return setErr(j.error || tr("Could not load. Please try again."));
    setD(j);
  }, [range, shop.id, tr]);
  useEffect(() => { load(); }, [load]);

  return (
    <div className="card staff-perf" style={{ display: "grid", gap: 10 }}>
      <div className="row" style={{ justifyContent: "space-between", gap: 8 }}>
        <strong>📊 {tr("Staff performance")}</strong>
        <div className="row" style={{ gap: 6 }} role="group" aria-label={tr("Period")}>
          {[["today", tr("Today")], ["yesterday", tr("Yesterday")], ["week", tr("Last 7 days")]].map(([k, l]) => (
            <button key={k} type="button" aria-pressed={range === k} onClick={() => setRange(k)} className={range === k ? "btn-tur" : "btn-soft"} style={{ minHeight: 32, padding: "0 10px", fontSize: 13 }}>{l}</button>
          ))}
        </div>
      </div>
      {err && <p className="muted" role="alert" style={{ margin: 0 }}>{err}</p>}
      {!d && !err && <p className="muted" style={{ margin: 0 }}>{tr("Loading…")}</p>}
      {d && !d.recording && <p className="muted" style={{ margin: 0 }}>{tr("Needs the latest database update (050) to record who served each order.")}</p>}
      {d && d.recording && (
        <>
          <div style={{ overflowX: "auto" }}>
            <table className="perf-table" style={{ width: "100%", borderCollapse: "collapse", fontSize: 14 }}>
              <thead><tr style={{ textAlign: "left" }}>
                <th>{tr("Person")}</th><th style={{ textAlign: "right" }}>{tr("Handed over")}</th><th style={{ textAlign: "right" }}>{tr("Marked ready")}</th>
                <th style={{ textAlign: "right" }}>{tr("Sales")}</th><th style={{ textAlign: "right" }}>{tr("Avg time to ready")}</th><th style={{ textAlign: "right" }}>{tr("On duty")}</th><th style={{ textAlign: "right" }}>{tr("Orders / hour")}</th>
              </tr></thead>
              <tbody>
                {d.rows.map((r) => (
                  <Fragment key={r.user_id}>
                    <tr style={{ borderTop: "1px solid #eee" }}>
                      <td>
                        {r.shifts.length ? (
                          <button type="button" onClick={() => setOpen(open === r.user_id ? "" : r.user_id)} style={{ background: "none", border: 0, padding: 0, font: "inherit", color: "inherit", textAlign: "left", cursor: "pointer" }} aria-expanded={open === r.user_id}>
                            <strong>{r.name || tr(ROLE[r.role] || r.role)}</strong> {open === r.user_id ? "▾" : "▸"}<br /><span className="muted" style={{ fontSize: 12 }}>{tr(ROLE[r.role] || r.role)}</span>
                          </button>
                        ) : (
                          <span><strong>{r.name || tr(ROLE[r.role] || r.role)}</strong><br /><span className="muted" style={{ fontSize: 12 }}>{tr(ROLE[r.role] || r.role)}</span></span>
                        )}
                      </td>
                      <td style={{ textAlign: "right" }}>{r.handed}</td>
                      <td style={{ textAlign: "right" }}>{r.readied}</td>
                      <td style={{ textAlign: "right" }}>{rupees(r.sales)}</td>
                      <td style={{ textAlign: "right" }}>{r.avgPrepMin === null ? "—" : `${r.avgPrepMin} ${tr("min")}`}</td>
                      <td style={{ textAlign: "right" }}>{r.minutes ? hm(r.minutes) : "—"}</td>
                      <td style={{ textAlign: "right" }}>{r.perHour === null ? "—" : r.perHour}</td>
                    </tr>
                    {open === r.user_id && r.shifts.map((s, i) => (
                      <tr key={`${r.user_id}-${i}`} className="muted" style={{ fontSize: 13 }}>
                        <td style={{ paddingLeft: 14 }}>{tr("Shift")} {clock(s.in_at)} – {s.out_at ? clock(s.out_at) : tr("now")}</td>
                        <td style={{ textAlign: "right" }}>{s.handed}</td><td style={{ textAlign: "right" }}>{s.readied}</td><td /><td /><td style={{ textAlign: "right" }}>{hm(s.minutes)}</td><td />
                      </tr>
                    ))}
                  </Fragment>
                ))}
              </tbody>
            </table>
          </div>
          <span className="muted" style={{ fontSize: 13 }}>
            {d.total} {tr("orders in this period.")}{d.notRecorded > 0 ? ` ${d.notRecorded} ${tr("from before this report started, so nobody is shown for them.")}` : ""} {tr("Hours come from staff attendance (breaks taken off).")}
          </span>
        </>
      )}
    </div>
  );
}
