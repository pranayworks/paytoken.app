"use client";
import { useState } from "react";
import { supabaseBrowser } from "@/lib/supabaseBrowser";
import { hoursText } from "@/lib/hours";
import { useTr, useOwnerText } from "@/components/owner/OwnerShell";
import { DAY_NAMES } from "@/lib/ownerTe";

const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const hhmm = (t) => (t ? t.slice(0, 5) : "");

// Shop hours: QR orders work only while the shop is open. Customers see "Closed, opens at…".
export default function ShopHours({ shop, onChange }) {
  const tr = useTr();
  const { lang } = useOwnerText();
  const days7 = DAY_NAMES[lang] || DAY_NAMES.en;
  // "6:00 am – 10:00 pm · Closed Sun" in the owner's language.
  const hoursTr = (h) => { const t = hoursText(h); const [time, closed] = t.split(" · Closed "); const tt = time === "Open all day" ? tr("Open all day") : time;
    if (!closed) return tt; const names = closed.split(", ").map((d) => days7[DAY_NAMES.en.indexOf(d)] || d).join(", "); return `${tt} · ${tr("Closed {days}", { days: names })}`; };
  const [open, setOpen] = useState(hhmm(shop.opens_at) || "06:00");
  const [close, setClose] = useState(hhmm(shop.closes_at) || "22:00");
  const [days, setDays] = useState(shop.closed_days || []);
  // New shops start with times filled in (6 am – 10 pm), so the owner sees them straight away.
  const [allDay, setAllDay] = useState(false);
  const [msg, setMsg] = useState("");

  const save = async (e) => {
    e.preventDefault();
    if (!allDay && open === close) return;
    const patch = allDay ? { opens_at: null, closes_at: null, closed_days: days } : { opens_at: open, closes_at: close, closed_days: days };
    const { error } = await supabaseBrowser().from("shops").update(patch).eq("id", shop.id);
    setMsg(error ? error.message : `✓ ${hoursTr(patch)}`);
    if (!error) onChange();
  };
  const toggleDay = (d) => setDays((x) => (x.includes(d) ? x.filter((y) => y !== d) : [...x, d].sort()));

  return (
    <form onSubmit={save} className="card" id="hours" style={{ display: "grid", gap: 10, scrollMarginTop: 80 }}>
      <strong>🕕 {tr("Shop hours")}</strong>
      <span className="muted" style={{ fontSize: 14 }}>{tr("The QR takes orders only between these times. Outside them, customers who scan see \"The shop is closed now, please come back at 6:00 am\" and can't order. Now: {hours}", { hours: hoursTr(shop) })}</span>
      <div className="hours-mode" role="group" aria-label={tr("Shop hours")}>
        <button type="button" aria-pressed={!allDay} onClick={() => setAllDay(false)}>⏰ {tr("Set opening and closing time")}</button>
        <button type="button" aria-pressed={allDay} onClick={() => setAllDay(true)}>🔁 {tr("Open 24 hours")}</button>
      </div>
      {!allDay && (
        <div className="hours-times">
          <label>{tr("Opens at")}<input type="time" value={open} onChange={(e) => setOpen(e.target.value)} required /></label>
          <label>{tr("Closes at")}<input type="time" value={close} onChange={(e) => setClose(e.target.value)} required /></label>
        </div>
      )}
      {!allDay && open === close && <p className="err" style={{ margin: 0 }}>{tr("Opening and closing time can't be the same.")}</p>}
      {!allDay && close < open && open !== close && <p className="muted" style={{ margin: 0, fontSize: 13 }}>{tr("Closes after midnight: the QR stays on until {t} the next morning.", { t: close })}</p>}
      <div>
        <div style={{ fontSize: 14, fontWeight: 600, marginBottom: 6 }}>{tr("Weekly holiday (tap to mark closed)")}</div>
        <div className="row" style={{ gap: 6 }}>
          {DAYS.map((d, i) => (
            <button type="button" key={d} className="note-chip" aria-pressed={days.includes(i)} onClick={() => toggleDay(i)}>{days7[i] || d}</button>
          ))}
        </div>
      </div>
      <button className="btn-red" style={{ justifySelf: "start" }}>{tr("Save hours")}</button>
      {msg && <p role="status" className={msg.startsWith("✓") ? "okmsg" : "err"} style={{ margin: 0 }}>{msg}</p>}
    </form>
  );
}
