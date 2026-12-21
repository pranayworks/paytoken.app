"use client";
import { useCallback, useEffect, useState } from "react";
import QRCode from "qrcode";
import { QrCode, X } from "lucide-react";
import { supabaseBrowser } from "@/lib/supabaseBrowser";
import { useTr } from "@/components/owner/OwnerShell";
import { Badge } from "@/components/admin/ui";

async function call(shopId, query) {
  const { data } = await supabaseBrowser().auth.getSession();
  const r = await fetch(`/api/shops/${shopId}/attendance${query}`, { headers: { Authorization: `Bearer ${data.session?.access_token || ""}` }, cache: "no-store" });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || "Could not load");
  return j;
}
const hm = (min) => (min == null ? "—" : `${Math.floor(min / 60)}h ${String(min % 60).padStart(2, "0")}m`);
const clock = (d) => (d ? new Date(d).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit", timeZone: "Asia/Kolkata" }) : "—");
const thisMonth = () => new Date(Date.now() + 5.5 * 3600000).toISOString().slice(0, 7);

// The counter screen shows a QR that changes every 30 seconds; staff scan it with their own phone (signed in)
// to check in and out. A photo of the QR is useless a minute later, so nobody can check in from home.
export function CounterQr({ shopId, onClose }) {
  const tr = useTr();
  const [img, setImg] = useState("");
  const [err, setErr] = useState("");
  useEffect(() => {
    let stop = false, timer;
    const tick = async () => {
      try {
        const c = await call(shopId, "?view=code");
        if (stop) return;
        setImg(await QRCode.toDataURL(c.url, { width: 640, margin: 1 }));
        setErr("");
        timer = setTimeout(tick, Math.max(1000, c.nextInMs + 300));
      } catch (e) { if (!stop) { setErr(e.message); timer = setTimeout(tick, 5000); } }
    };
    tick();
    return () => { stop = true; clearTimeout(timer); };
  }, [shopId]);
  return (
    <div className="att-qr" role="dialog" aria-modal="true" aria-label={tr("Attendance QR")}>
      <button type="button" className="att-qr-close" onClick={onClose} aria-label={tr("Close")}><X size={28} /></button>
      <h2>{tr("Staff attendance")}</h2>
      <p>{tr("Scan with your own phone, then tap Mark entry or Mark exit.")}</p>
      {img ? <img src={img} alt={tr("Attendance QR")} /> : <div className="att-qr-wait">{err || tr("Loading…")}</div>}
      <p className="att-qr-note">{tr("The QR changes every 30 seconds, so a photo of it won't work later.")}</p>
    </div>
  );
}

export default function Attendance({ shop }) {
  const tr = useTr();
  const owner = (shop.role || "owner") === "owner";
  const [month, setMonth] = useState(thisMonth());
  const [d, setD] = useState(null);
  const [err, setErr] = useState("");
  const [showQr, setShowQr] = useState(false);
  const [shift, setShift] = useState({ start: "", end: "", late: 15 });
  const [saved, setSaved] = useState("");

  const load = useCallback(async () => {
    try {
      const j = await call(shop.id, `?view=list&month=${month}`);
      setD(j); setErr("");
      setShift({ start: j.shiftStart || "", end: j.shiftEnd || "", late: j.lateAfter ?? 15 });
    } catch (e) { setErr(e.message); }
  }, [shop.id, month]);
  useEffect(() => { load(); }, [load]);

  const saveShift = async (e) => {
    e.preventDefault();
    let { error } = await supabaseBrowser().from("shops").update({ shift_starts_at: shift.start || null, shift_ends_at: shift.end || null, late_after_min: Number(shift.late) || 0 }).eq("id", shop.id);
    if (error && /shift_ends_at/.test(error.message || "")) setSaved(tr("Shift end needs database update 036."));
    else setSaved(error ? tr("Could not save. Please try again.") : tr("Saved."));
    if (!error) load();
  };

  const today = (d?.shifts || []).filter((s) => s.day === d.today);
  return (
    <section className="card" style={{ display: "grid", gap: 14 }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
        <h3 style={{ margin: 0 }}>{tr("Attendance")}</h3>
        <button type="button" className="btn btn-red" onClick={() => setShowQr(true)}><QrCode size={18} /> {tr("Show attendance QR on this screen")}</button>
      </div>
      <p className="muted" style={{ margin: 0 }}>{tr("Staff scan the QR with their own phone and tap Mark entry when they arrive and Mark exit when they leave. Entry opens 1 hour before the shift. Leaving before the shift ends means that day isn't counted.")}</p>
      {showQr && <CounterQr shopId={shop.id} onClose={() => { setShowQr(false); load(); }} />}

      {owner && (
        <form onSubmit={saveShift} className="row" style={{ gap: 10, alignItems: "end" }}>
          <label style={{ display: "grid", gap: 4 }}>{tr("Shift starts at")}<input type="time" value={shift.start} onChange={(e) => setShift({ ...shift, start: e.target.value })} /></label>
          <label style={{ display: "grid", gap: 4 }}>{tr("Shift ends at")}<input type="time" value={shift.end} onChange={(e) => setShift({ ...shift, end: e.target.value })} /></label>
          <label style={{ display: "grid", gap: 4 }}>{tr("Late after (minutes)")}<input type="number" min={0} max={240} value={shift.late} onChange={(e) => setShift({ ...shift, late: e.target.value })} style={{ width: 90 }} /></label>
          <button className="btn">{tr("Save")}</button>
          {saved && <span role="status" className="muted">{saved}</span>}
        </form>
      )}

      {err && <p className="err" role="alert">{err}</p>}
      {d && (
        <>
          <h4 style={{ margin: "4px 0 0" }}>{tr("Today")}</h4>
          {today.length === 0 ? <p className="muted" style={{ margin: 0 }}>{tr("Nobody has checked in yet today.")}</p> : (
            <div className="table-scroll"><table className="ad-table">
              <thead><tr><th>{tr("Name")}</th><th>{tr("In")}</th><th>{tr("Out")}</th><th>{tr("Hours")}</th></tr></thead>
              <tbody>{today.map((s) => (
                <tr key={s.id}><td>{s.name}</td><td>{clock(s.in_at)}{s.late ? <div><Badge tone="amber">{tr("Late {n} min", { n: s.late })}</Badge></div> : null}</td><td>{s.out_at ? clock(s.out_at) : tr("Working")}{s.left_early ? <div><Badge tone="red">{tr("Left early: not counted")}</Badge></div> : null}</td><td>{hm(s.minutes)}</td></tr>
              ))}</tbody>
            </table></div>
          )}
          <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
            <h4 style={{ margin: 0 }}>{tr("This month")}</h4>
            <input type="month" value={month} max={thisMonth()} onChange={(e) => setMonth(e.target.value || thisMonth())} aria-label={tr("Month")} />
          </div>
          {d.summary.length === 0 ? <p className="muted" style={{ margin: 0 }}>{tr("No attendance this month.")}</p> : (
            <div className="table-scroll"><table className="ad-table">
              <thead><tr><th>{tr("Name")}</th><th className="num">{tr("Days counted")}</th><th className="num">{tr("Hours")}</th><th className="num">{tr("Late days")}</th><th className="num">{tr("Left early")}</th></tr></thead>
              <tbody>{d.summary.map((p) => (
                <tr key={p.user_id}><td>{p.name}</td><td className="num">{p.days}</td><td className="num">{hm(p.minutes)}</td><td className="num">{p.lateDays}</td><td className="num">{p.earlyDays || 0}</td></tr>
              ))}</tbody>
            </table></div>
          )}
        </>
      )}
    </section>
  );
}
