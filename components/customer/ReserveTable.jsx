"use client";
import { useCallback, useEffect, useMemo, useState } from "react";
import Sheet from "@/components/customer/Sheet";

const key = (shopId) => `pt_booking_${shopId}`;
const indiaNow = () => new Date(Date.now() + 5.5 * 3600000);
const indiaDay = (plus = 0) => new Date(Date.now() + 5.5 * 3600000 + plus * 86400000).toISOString().slice(0, 10);
const toMin = (t) => { const m = /^(\d{1,2}):(\d{2})/.exec(t || ""); return m ? Number(m[1]) * 60 + Number(m[2]) : null; };
const hhmm = (m) => `${String(Math.floor(m / 60) % 24).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
const label12 = (m) => { const h = Math.floor(m / 60) % 24, mm = m % 60; return `${((h + 11) % 12) + 1}:${String(mm).padStart(2, "0")} ${h < 12 ? "am" : "pm"}`; };
const whenText = (iso, lang) => new Date(iso).toLocaleString(lang === "te" ? "te-IN" : lang === "hi" ? "hi-IN" : "en-IN", { timeZone: "Asia/Kolkata", weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });

// Half-hour slots for a day within the shop's hours, at least 30 minutes from now (the server checks again).
function slotsFor(shop, date) {
  const day = new Date(`${date}T12:00:00+05:30`).getUTCDay();
  if ((shop.closed_days || []).includes(day)) return [];
  let open = toMin(shop.opens_at), close = toMin(shop.closes_at);
  if (open == null || close == null || open === close) { open = 7 * 60; close = 23 * 60; }
  if (close <= open) close += 24 * 60; // closes after midnight
  const out = [];
  const now = indiaNow(), today = now.toISOString().slice(0, 10) === date;
  const earliest = today ? now.getUTCHours() * 60 + now.getUTCMinutes() + 30 : -1;
  for (let m = Math.ceil(open / 30) * 30; m <= close - 30 && m < 24 * 60; m += 30) if (m >= earliest) out.push(m);
  return out;
}

// "📅 Reserve a table" on the customer menu: name, mobile, guests, day and time; the shop confirms on WhatsApp or by phone.
// The request is remembered on this phone, so the customer sees when it is confirmed.
export default function ReserveTable({ shop, t, lang }) {
  const [open, setOpen] = useState(false);
  const [mine, setMine] = useState(null); // { id, code, at, guests, status }
  const [f, setF] = useState({ name: "", phone: "", guests: 2, date: indiaDay(0), time: "", note: "" });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  useEffect(() => { try { const v = JSON.parse(localStorage.getItem(key(shop.id)) || "null"); if (v?.id) setMine(v); } catch {} }, [shop.id]);
  const refresh = useCallback(async (b) => {
    if (!b?.id) return;
    try {
      const r = await fetch(`/api/shops/${shop.id}/reserve?id=${b.id}&c=${encodeURIComponent(b.code)}`, { cache: "no-store" });
      if (r.status === 404) { localStorage.removeItem(key(shop.id)); setMine(null); return; }
      const j = r.ok ? await r.json() : null;
      if (j) { const next = { ...b, ...j }; setMine(next); try { localStorage.setItem(key(shop.id), JSON.stringify(next)); } catch {} }
    } catch {}
  }, [shop.id]);
  useEffect(() => {
    if (!mine?.id) return;
    if (new Date(mine.at).getTime() < Date.now() - 3 * 3600000) { try { localStorage.removeItem(key(shop.id)); } catch {} setMine(null); return; } // old booking: forget it
    refresh(mine);
    if (mine.status !== "requested") return;
    const iv = setInterval(() => refresh(mine), 20000);
    return () => clearInterval(iv);
  }, [mine?.id, mine?.status]); // eslint-disable-line react-hooks/exhaustive-deps

  const slots = useMemo(() => slotsFor(shop, f.date), [shop, f.date]);
  useEffect(() => { if (slots.length && !slots.includes(toMin(f.time))) setF((x) => ({ ...x, time: hhmm(slots[Math.min(slots.length - 1, Math.floor(slots.length / 2))]) })); if (!slots.length) setF((x) => ({ ...x, time: "" })); }, [slots]); // eslint-disable-line react-hooks/exhaustive-deps

  const send = async (e) => {
    e.preventDefault();
    if (busy) return;
    if (!f.name.trim()) return setErr(t.bk.needName);
    if (!/^[6-9]\d{9}$/.test(f.phone)) return setErr(t.bk.needPhone);
    if (!f.time) return setErr(t.bk.needTime);
    setBusy(true); setErr("");
    try {
      const r = await fetch(`/api/shops/${shop.id}/reserve`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...f, name: f.name.trim(), note: f.note.trim() }) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(j.error || t.bk.failed);
      const b = { id: j.id, code: j.code, at: j.at, guests: j.guests, status: "requested" };
      try { localStorage.setItem(key(shop.id), JSON.stringify(b)); } catch {}
      setMine(b); setOpen(false);
    } catch (x) { setErr(x.message || t.bk.failed); }
    setBusy(false);
  };

  const days = [0, 1, 2, 3, 4, 5, 6].map((n) => indiaDay(n));
  return (
    <>
      <button type="button" className="btn reserve-btn" onClick={() => { setOpen(true); setErr(""); }}>📅 {t.bk.button}</button>
      {mine && (
        <div className={`card booking-card ${mine.status}`} role="status">
          <strong>📅 {mine.status === "booked" || mine.status === "seated" ? t.bk.confirmed : mine.status === "requested" ? t.bk.waiting : t.bk.declined}</strong>
          <span>{whenText(mine.at, lang)} · {t.bk.guestsN(mine.guests)}{mine.table ? ` · ${t.bk.table(mine.table)}` : ""}</span>
          {mine.status === "requested" && <span className="muted">{t.bk.waitingNote}</span>}
          {mine.status !== "requested" && <button type="button" className="btn-soft" onClick={() => { try { localStorage.removeItem(key(shop.id)); } catch {} setMine(null); }}>{t.bk.dismiss}</button>}
        </div>
      )}
      {open && (
        <Sheet title={t.bk.title} onClose={() => setOpen(false)} busy={busy} closeLabel={t.close || "Close"}>
          <form className="reserve-form" onSubmit={send}>
            <label>{t.bk.name}<input required maxLength={60} autoComplete="name" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></label>
            <label>{t.bk.mobile}<input required type="tel" inputMode="numeric" maxLength={10} autoComplete="tel-national" value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value.replace(/\D/g, "").slice(0, 10) })} placeholder="9876543210" /></label>
            <div className="reserve-row">
              <span>{t.bk.guests}</span>
              <span className="reserve-step">
                <button type="button" className="btn-soft" onClick={() => setF({ ...f, guests: Math.max(1, f.guests - 1) })} aria-label="−">−</button>
                <b aria-live="polite">{f.guests}</b>
                <button type="button" className="btn-soft" onClick={() => setF({ ...f, guests: Math.min(20, f.guests + 1) })} aria-label="+">+</button>
              </span>
            </div>
            <div className="reserve-days" role="group" aria-label={t.bk.day}>
              {days.map((d, i) => (
                <button key={d} type="button" className={f.date === d ? "btn-ok" : "btn-soft"} aria-pressed={f.date === d} onClick={() => setF({ ...f, date: d })}>
                  {i === 0 ? t.bk.today : i === 1 ? t.bk.tomorrow : new Date(`${d}T12:00:00+05:30`).toLocaleDateString(lang === "te" ? "te-IN" : lang === "hi" ? "hi-IN" : "en-IN", { weekday: "short", day: "numeric" })}
                </button>
              ))}
            </div>
            <label>{t.bk.time}
              {slots.length ? (
                <select value={f.time} onChange={(e) => setF({ ...f, time: e.target.value })}>
                  {slots.map((m) => <option key={m} value={hhmm(m)}>{label12(m)}</option>)}
                </select>
              ) : <span className="muted">{t.bk.noSlots}</span>}
            </label>
            <label>{t.bk.note}<input maxLength={200} value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} placeholder={t.bk.notePh} /></label>
            {err && <p className="err" role="alert" style={{ margin: 0 }}>{err}</p>}
            <button className="btn btn-red reserve-send" disabled={busy || !f.time}>{busy ? t.bk.sending : t.bk.send}</button>
            <p className="muted" style={{ margin: 0, fontSize: 13 }}>{t.bk.how}</p>
          </form>
        </Sheet>
      )}
    </>
  );
}
