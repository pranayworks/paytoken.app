"use client";
import { useEffect, useState } from "react";
import { THEMES, offerLive } from "@/lib/offers";
import { rupees } from "@/lib/format";

// The offer in the customer's language: "10% off", "Tea at just ₹10", "Buy 2 get 1 free"…
export function offerText(o, names, t) {
  const f = t.offer;
  const list = (o.item_ids || []).map((id) => names[id]).filter(Boolean).slice(0, 3).join(", ");
  if (o.kind === "pct") return f.pct(o.value) + (list ? f.on(list) : "") + (o.min_bill ? f.minBill(rupees(o.min_bill)) : "") + (o.max_off ? f.upTo(rupees(o.max_off)) : "");
  if (o.kind === "flat") return f.flat(rupees(o.value), rupees(o.min_bill));
  if (o.kind === "price") return f.price(list, rupees(o.value));
  if (o.kind === "bxgy") return f.bxgy(o.buy, o.get) + (list ? ` · ${list}` : "");
  if (o.kind === "combo") return f.combo((o.item_ids || []).map((id) => names[id]).filter(Boolean).join(" + "), rupees(o.value));
  if (o.kind === "points2") return f.points2;
  return "";
}
const span = (ms, t) => {
  const m = Math.max(1, Math.round(ms / 60000));
  const d = Math.floor(m / 1440), h = Math.floor((m % 1440) / 60), mm = m % 60;
  return d ? `${d}${t.offer.d} ${h}${t.offer.h}` : h ? `${h}${t.offer.h} ${mm}${t.offer.m}` : `${mm}${t.offer.m}`;
};

// Festival / offer banner(s) on the menu, with a live countdown. Shows offers on now and ones starting soon.
export default function OfferBanner({ offers, names, t }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => { const k = setInterval(() => setNow(Date.now()), 30000); return () => clearInterval(k); }, []);
  const shown = (offers || []).map((o) => ({ o, live: offerLive(o, new Date(now)), starts: o.starts_at ? new Date(o.starts_at).getTime() : 0 }))
    .filter((x) => x.live || x.starts > now).sort((a, b) => Number(b.live) - Number(a.live)).slice(0, 2);
  if (!shown.length) return null;
  return (
    <div className="offer-stack">
      {shown.map(({ o, live, starts }) => {
        const th = THEMES[o.theme] || THEMES.none;
        return (
          <section key={o.id} className={`offer-banner th-${o.theme || "none"}${live ? " live" : " soon"}`} aria-label={o.name}>
            <span className="offer-emoji" aria-hidden="true">{th.emoji || "🎉"}</span>
            <div className="offer-text">
              <b>{o.name}</b>
              <span>{offerText(o, names, t)}</span>
              {o.note && <small>{o.note}</small>}
            </div>
            <span className="offer-time">
              {live ? `⏳ ${t.offer.endsIn(span(new Date(o.ends_at).getTime() - now, t))}` : `🔜 ${t.offer.startsIn(span(starts - now, t))}`}
              {o.daily_from && <small>{t.offer.hours(o.daily_from, o.daily_to)}</small>}
            </span>
          </section>
        );
      })}
    </div>
  );
}
