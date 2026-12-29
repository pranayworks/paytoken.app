"use client";
import CashChecks from "@/components/owner/CashChecks";
import { useEffect, useState } from "react";
import { hasFeature } from "@/lib/features";
import Locked from "@/components/owner/Locked";
import { supabaseBrowser } from "@/lib/supabaseBrowser";
import { indiaToday, rupees } from "@/lib/format";
import RefundsDay from "@/components/owner/RefundsDay";
import CounterDay from "@/components/owner/CounterDay";
import { summaryText } from "@/lib/summary";

const change = (now, before) => {
  if (!before) return now ? "new" : "–";
  const pct = Math.round(((now - before) / before) * 100);
  return `${pct >= 0 ? "▲" : "▼"} ${Math.abs(pct)}%`;
};
const hourLabel = (h) => `${((h + 11) % 12) + 1} ${h < 12 ? "am" : "pm"}`;

function Bars({ rows, value, label, extra }) {
  const max = Math.max(1, ...rows.map(value));
  return (
    <div className="bars">
      {rows.map((r, i) => (
        <div className="bar" key={i}>
          <span>{label(r)}</span>
          <div className="fill" style={{ width: `${(value(r) / max) * 100}%` }} />
          <span style={{ fontVariantNumeric: "tabular-nums" }}>{extra(r)}</span>
        </div>
      ))}
    </div>
  );
}

export default function SalesReport({ shop }) {
  const [day, setDay] = useState("");
  const [r, setR] = useState(null);
  const [error, setError] = useState("");

  useEffect(() => setDay(indiaToday()), []);
  useEffect(() => {
    if (!day) return;
    setR(null);
    supabaseBrowser().rpc("sales_report", { p_shop_id: shop.id, p_day: day }).then(({ data, error: err }) => {
      if (err) setError(err.message);
      else { setError(""); setR(data); }
    });
  }, [shop.id, day]);

  const t = r?.today || { orders: 0, revenue: 0 };
  const busiest = r?.hours?.length ? [...r.hours].sort((a, b) => b.orders - a.orders || a.hour - b.hour)[0].hour : null;
  const shareText = r && summaryText({
    shopName: shop.name, day, orders: t.orders, revenue: t.revenue,
    cups: r.items.reduce((n, i) => n + i.qty, 0), topItem: hasFeature(shop, "insights") ? r.items[0]?.name : "", busyHour: hasFeature(shop, "insights") ? busiest : null, yesterdayRevenue: r.yesterday.revenue,
  });
  const cards = r && [
    ["Money received", rupees(t.revenue), `${change(t.revenue, r.yesterday.revenue)} vs yesterday · ${change(t.revenue, r.last_week.revenue)} vs last week`],
    ["Orders", t.orders, `Yesterday ${r.yesterday.orders} · Last week ${r.last_week.orders}`],
    ["Average bill", rupees(t.orders ? Math.round(t.revenue / t.orders) : 0), "Per paid order"],
    ["Feedback", `👍 ${r.feedback?.up || 0}  👎 ${r.feedback?.down || 0}`, "From customers today"],
    ...(r.split ? [["Cash vs UPI", `💵 ${rupees(r.split.cash)} · 📲 ${rupees(r.split.online)}`, "Cash counts only after staff tap \"Cash received\""]] : []),
    ...(r.split && (r.split.swiggy > 0 || r.split.zomato > 0) ? [["Swiggy / Zomato", `🛵 ${rupees(r.split.swiggy || 0)} · 🍽️ ${rupees(r.split.zomato || 0)}`, "Paid on the apps; the apps send this money to you"]] : []),
    ...(r.split?.tips > 0 ? [["Tips", rupees(r.split.tips), "Added by customers on top of their bill"]] : []),
    ...(r.cash_pending?.orders ? [["Cash not collected", rupees(r.cash_pending.amount), `${r.cash_pending.orders} cash order(s) still waiting at the counter`]] : []),
  ];

  return (
    <div style={{ display: "grid", gap: 18 }}>
      <div className="row" style={{ justifyContent: "space-between" }}>
        <h2 style={{ fontSize: 24 }}>Sales report</h2>
        <label className="row" style={{ gap: 6 }}>Day
          <input type="date" value={day} max={indiaToday()} onChange={(e) => e.target.value && setDay(e.target.value)} />
        </label>
      </div>
      <p className="muted" style={{ margin: 0, fontSize: 14 }}>Only paid QR orders are counted. Cash sold at the counter is not included.</p>
      {error && <p className="err">{error}</p>}
      {!r && !error && <p className="muted">Loading…</p>}
      {r && (
        <>
          <a className="btn" style={{ background: "#25d366", color: "#08321a", justifySelf: "start" }} target="_blank" rel="noreferrer"
            href={`https://wa.me/?text=${encodeURIComponent(shareText)}`}>📲 Share this day&apos;s summary on WhatsApp</a>
          <div className="grid">
            {cards.map(([label, value, sub]) => (
              <div key={label} className="card">
                <div className="muted" style={{ fontSize: 14 }}>{label}</div>
                <div style={{ fontSize: 30, fontWeight: 800 }}>{value}</div>
                <div className="muted" style={{ fontSize: 13 }}>{sub}</div>
              </div>
            ))}
          </div>
          {hasFeature(shop, "insights") ? (<>
          <div className="card">
            <h3 style={{ marginBottom: 12 }}>What sold</h3>
            {r.items.length ? <Bars rows={r.items} value={(i) => i.qty} label={(i) => i.name} extra={(i) => `${i.qty} · ${rupees(i.revenue)}`} />
              : <p className="muted" style={{ margin: 0 }}>No sales on this day.</p>}
          </div>
          <div className="card">
            <h3 style={{ marginBottom: 12 }}>Busiest hours</h3>
            {r.hours.length ? <Bars rows={r.hours} value={(h) => h.orders} label={(h) => hourLabel(h.hour)} extra={(h) => `${h.orders} orders · ${rupees(h.revenue)}`} />
              : <p className="muted" style={{ margin: 0 }}>No orders on this day.</p>}
          </div>
          </>) : <Locked shop={shop} feature="insights" />}
          <RefundsDay shop={shop} day={day} />
          <CounterDay shop={shop} day={day} />
          {r.complaints.length > 0 && (
            <div className="card">
              <h3 style={{ marginBottom: 8 }}>What customers didn&apos;t like</h3>
              <ul style={{ margin: 0, paddingLeft: 20 }}>
                {r.complaints.map((c, i) => <li key={i}>Token #{c.token}: {c.note}</li>)}
              </ul>
            </div>
          )}
        </>
      )}
      <CashChecks shop={shop} />
    </div>
  );
}
