"use client";
import { useState } from "react";
import { MapPin, LocateFixed } from "lucide-react";
import { parsePoint, validPoint, RADIUS_CHOICES, mapLink } from "@/lib/geo";

// The shop's GPS guard: where the shop is, how far around it counts as "at the shop", and on/off.
// value = { lat, lng, radius, on }. tr translates (owner pages); admin passes nothing (English).
export default function GeoPicker({ value, onChange, tr = (s, v) => (v ? s.replace(/\{(\w+)\}/g, (_, k) => v[k]) : s), compact = false }) {
  const v = { lat: null, lng: null, radius: 100, on: false, ...value };
  const [paste, setPaste] = useState("");
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);
  const has = validPoint({ lat: v.lat, lng: v.lng });
  const set = (patch) => onChange({ ...v, ...patch });

  const here = () => {
    if (!navigator.geolocation) return setMsg(tr("This phone can't share its location."));
    setBusy(true); setMsg("");
    navigator.geolocation.getCurrentPosition(
      (p) => {
        setBusy(false);
        const acc = Math.round(p.coords.accuracy || 0);
        set({ lat: Number(p.coords.latitude.toFixed(6)), lng: Number(p.coords.longitude.toFixed(6)), on: true });
        setMsg(acc > 60 ? tr("Saved, but the GPS was rough (±{n} m). Stand outside the shop door and tap again for a better reading.", { n: acc }) : tr("Location found (±{n} m).", { n: acc }));
      },
      (e) => { setBusy(false); setMsg(e.code === 1 ? tr("Location is blocked. Allow location for this website in the browser, then tap again.") : tr("Could not get the location. Turn on GPS and try again.")); },
      { enableHighAccuracy: true, timeout: 20000, maximumAge: 0 },
    );
  };
  const usePaste = () => {
    const p = parsePoint(paste);
    if (!p) return setMsg(tr("Couldn't read that. Paste a Google Maps link with the pin, or numbers like 17.4401, 78.3489."));
    set({ lat: Number(p.lat.toFixed(6)), lng: Number(p.lng.toFixed(6)), on: true }); setPaste(""); setMsg(tr("Location set."));
  };

  return (
    <div className="geo-box">
      <div className="geo-head"><MapPin size={18} /> <b>{tr("GPS guard")}</b> <span className="muted">{tr("QR orders only from phones at the shop")}</span></div>
      <div className="geo-row">
        <button type="button" className="ad-btn primary" onClick={here} disabled={busy}><LocateFixed size={16} /> {busy ? tr("Finding…") : tr("Use my location (I'm at the shop)")}</button>
        {has && <a className="ad-btn" href={mapLink(v)} target="_blank" rel="noreferrer">{tr("Check on map")}</a>}
      </div>
      {!compact && (
        <div className="geo-row">
          <input value={paste} onChange={(e) => setPaste(e.target.value)} placeholder={tr("Or paste a Google Maps link / 17.4401, 78.3489")} aria-label={tr("Shop location")} style={{ flex: "1 1 220px" }} />
          <button type="button" className="ad-btn" onClick={usePaste} disabled={!paste.trim()}>{tr("Use this")}</button>
        </div>
      )}
      <div className="geo-row">
        <span className={has ? "" : "muted"}>{has ? `📍 ${v.lat}, ${v.lng}` : tr("No location set yet")}</span>
        <label className="geo-inline">{tr("Distance")}
          <select value={v.radius} onChange={(e) => set({ radius: Number(e.target.value) })}>
            {RADIUS_CHOICES.map((r) => <option key={r} value={r}>{r} m{r === 100 ? ` (${tr("best")})` : ""}</option>)}
          </select>
        </label>
        <label className="geo-inline"><input type="checkbox" checked={!!v.on && has} disabled={!has} onChange={(e) => set({ on: e.target.checked })} /> {tr("Guard on")}</label>
      </div>
      {msg && <p className="geo-msg" role="status">{msg}</p>}
      <p className="muted geo-help">{tr("Phone GPS can be off by 10–50 m, more inside buildings, so 100 m works best. Orders for later and \"on my way\" can still come from outside, but only paid by UPI first. Customers' locations are only checked, never saved.")}</p>
    </div>
  );
}
