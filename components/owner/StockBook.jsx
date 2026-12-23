"use client";
import { useCallback, useEffect, useState } from "react";
import { useTr } from "@/components/owner/OwnerShell";
import { indiaToday } from "@/lib/format";
import { stockApi } from "@/components/owner/useStockApi";

const yday = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date(Date.now() - 86400000));
const clock = (t) => new Date(t).toLocaleTimeString("en-IN", { timeZone: "Asia/Kolkata", hour: "numeric", minute: "2-digit" });

// The stock book: enter what came in ("+10"), see added / sold / left per item for today or yesterday,
// and every change with who did it. Items with a count go sold out by themselves at 0 and come back when restocked.
export default function StockBook({ shop }) {
  const tr = useTr();
  const [day, setDay] = useState(indiaToday());
  const [d, setD] = useState(null);
  const [add, setAdd] = useState({}); // itemId → number typed
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState("");
  const [showAll, setShowAll] = useState(false);
  const boss = ["owner", "manager"].includes(shop.role);
  const load = useCallback(async () => setD(await stockApi(shop.id, { day })), [shop.id, day]);
  useEffect(() => { load(); }, [load]);
  if (!d) return <p className="muted">{tr("Loading…")}</p>;
  if (d.error) return <p className="err">{d.error}</p>;
  if (d.needs045) return <p className="card">{tr("Stock needs the latest database update (045). Please ask Paytoken.")}</p>;
  const tracked = d.items.filter((i) => i.stock !== null && i.stock !== undefined);
  const untracked = d.items.filter((i) => i.stock === null || i.stock === undefined);
  const send = async (item, body, okText) => {
    setBusy(item.id); setMsg("");
    const r = await stockApi(shop.id, { method: "POST", body: { itemId: item.id, ...body } });
    setBusy("");
    if (r.error) return setMsg(`⚠️ ${r.error}`);
    setMsg(`✓ ${okText}`); setAdd({ ...add, [item.id]: "" }); load();
  };
  const addIn = (item) => {
    const n = parseInt(add[item.id], 10);
    if (!(n >= 1)) return setMsg(`⚠️ ${tr("Type how many came in for {i}.", { i: item.name })}`);
    send(item, { add: n }, tr("{i}: +{n} added. Now {t}.", { i: item.name, n, t: (item.stock || 0) + n }));
  };
  const start = (item) => {
    const n = parseInt(add[item.id], 10);
    if (!(n >= 0)) return setMsg(`⚠️ ${tr("Type how many {i} you have now.", { i: item.name })}`);
    send(item, { count: n }, tr("{i}: tracking started with {n}.", { i: item.name, n }));
  };
  const totalSold = tracked.reduce((n, i) => n + i.day.sold - i.day.returned, 0);
  return (
    <div style={{ display: "grid", gap: 14 }}>
      {d.today && !d.entered && tracked.length > 0 && <div className="stock-remind">☀️ <b>{tr("Good morning! Enter today's stock.")}</b> {tr("Type how many came in next to each item and tap +.")}</div>}
      {d.low?.length > 0 && (
        <div className="stock-low" role="status">
          <b>📦 {tr("Running low:")}</b> {d.low.map((l) => `${l.name} (${l.stock === 0 ? tr("finished") : tr("{n} left", { n: l.stock })})`).join(", ")}
        </div>
      )}
      <div className="row" style={{ gap: 8, alignItems: "center", flexWrap: "wrap" }}>
        <button type="button" className={`chip${day === indiaToday() ? " on" : ""}`} onClick={() => setDay(indiaToday())}>{tr("Today")}</button>
        <button type="button" className={`chip${day === yday() ? " on" : ""}`} onClick={() => setDay(yday())}>{tr("Yesterday")}</button>
        <input type="date" value={day} max={indiaToday()} onChange={(e) => e.target.value && setDay(e.target.value)} aria-label={tr("Pick a day")} />
        {tracked.length > 0 && <span className="muted" style={{ fontSize: 14 }}>{tr("{n} sold from stock on this day", { n: totalSold })}</span>}
      </div>
      {msg && <p role="status" className={msg.startsWith("⚠️") ? "err" : "okmsg"} style={{ margin: 0 }}>{msg}</p>}

      {tracked.length === 0 ? (
        <div className="card muted">{tr("No items are being counted yet. Pick items below (cigarettes, Thums Up, packets…), type how many you have, and tap Start.")}</div>
      ) : (
        <div className="card" style={{ padding: 0, overflowX: "auto" }}>
          <table className="stock-table">
            <thead><tr><th>{tr("Item")}</th><th>{tr("Added")}</th><th>{tr("Sold")}</th><th>{tr("Left now")}</th>{d.today && <th>{tr("Add stock")}</th>}</tr></thead>
            <tbody>
              {tracked.map((i) => (
                <tr key={i.id} className={i.stock <= (i.low_at ?? 2) ? "low" : ""}>
                  <td><b>{i.name}</b>{boss && <small className="muted"> · {tr("alert at {n}", { n: i.low_at ?? 2 })} <button type="button" className="cup-name-btn" onClick={() => { const v = window.prompt(tr("Tell me when {i} is down to how many?", { i: i.name }), String(i.low_at ?? 2)); if (v !== null) send(i, { lowAt: v }, tr("Alert level saved.")); }}>✎</button></small>}</td>
                  <td>{i.day.added || "–"}</td>
                  <td>{i.day.sold - i.day.returned || "–"}</td>
                  <td><b className={i.stock === 0 ? "stock-zero" : ""}>{i.stock === 0 ? tr("0 (sold out)") : i.stock}</b></td>
                  {d.today && (
                    <td>
                      <span className="row" style={{ gap: 6, flexWrap: "nowrap" }}>
                        <input inputMode="numeric" value={add[i.id] || ""} onChange={(e) => setAdd({ ...add, [i.id]: e.target.value.replace(/\D/g, "").slice(0, 5) })} placeholder="10" aria-label={tr("How many came in: {i}", { i: i.name })} style={{ width: 70 }} onKeyDown={(e) => e.key === "Enter" && addIn(i)} />
                        <button type="button" className="btn-red" style={{ padding: "0 12px" }} disabled={busy === i.id} onClick={() => addIn(i)}>+</button>
                      </span>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {d.today && boss && untracked.length > 0 && (
        <div className="card" style={{ display: "grid", gap: 8 }}>
          <button type="button" className="btn-soft" onClick={() => setShowAll(!showAll)} style={{ justifySelf: "start" }}>{showAll ? "▾" : "▸"} {tr("Start counting more items ({n})", { n: untracked.length })}</button>
          {showAll && untracked.map((i) => (
            <div key={i.id} className="row" style={{ gap: 8, alignItems: "center" }}>
              <span style={{ flex: 1 }}>{i.name} <small className="muted">{i.category}</small></span>
              <input inputMode="numeric" value={add[i.id] || ""} onChange={(e) => setAdd({ ...add, [i.id]: e.target.value.replace(/\D/g, "").slice(0, 5) })} placeholder={tr("How many now")} style={{ width: 110 }} />
              <button type="button" className="btn-soft" disabled={busy === i.id} onClick={() => start(i)}>{tr("Start")}</button>
            </div>
          ))}
        </div>
      )}

      {d.moves?.length > 0 && (
        <details className="card">
          <summary><b>{tr("Stock book: every change ({n})", { n: d.moves.length })}</b></summary>
          <ul style={{ margin: "8px 0 0", paddingLeft: 18, fontSize: 14 }}>
            {d.moves.map((m, k) => (
              <li key={k}>{clock(m.at)} · <b>{m.item_name}</b> · {m.kind === "add" ? `+${m.qty} ${tr("added")}` : m.kind === "sale" ? `−${m.qty} ${tr("sold")}` : m.kind === "return" ? `+${m.qty} ${tr("returned (cancelled order)")}` : tr("counted: {n}", { n: m.qty })} → {m.after} {tr("left")}{m.by_name ? ` · ${m.by_name}` : ""}</li>
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}
