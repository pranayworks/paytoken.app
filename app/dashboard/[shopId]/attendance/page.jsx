"use client";
import { use, useCallback, useEffect, useRef, useState } from "react";
import { ScanLine, X } from "lucide-react";
import ShopFrame from "@/components/owner/ShopFrame";
import { useTr } from "@/components/owner/OwnerShell";
import { supabaseBrowser } from "@/lib/supabaseBrowser";
import { CounterQr } from "@/components/owner/Attendance";
import { QrCode } from "lucide-react";

const clock = (d) => (d ? new Date(d).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit", timeZone: "Asia/Kolkata" }) : "—");
const dayName = (d) => new Date(`${d}T00:00:00+05:30`).toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short", timeZone: "Asia/Kolkata" });
const hm = (m) => (m == null ? "—" : `${Math.floor(m / 60)}h ${String(m % 60).padStart(2, "0")}m`);
const token = async () => (await supabaseBrowser().auth.getSession()).data.session?.access_token || "";

// The phone camera reads the counter screen's attendance QR right here (no separate app needed).
function Scanner({ onCode, onClose }) {
  const tr = useTr();
  const video = useRef(null);
  const [err, setErr] = useState("");
  useEffect(() => {
    let stream, stop = false, raf;
    (async () => {
      try {
        const jsQR = (await import("jsqr")).default;
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment" }, audio: false });
        const v = video.current; v.srcObject = stream; v.setAttribute("playsinline", "true"); await v.play();
        const c = document.createElement("canvas"); const ctx = c.getContext("2d", { willReadFrequently: true });
        const tick = () => {
          if (stop) return;
          if (v.videoWidth) {
            const w = 480, h = Math.round((v.videoHeight / v.videoWidth) * w);
            c.width = w; c.height = h; ctx.drawImage(v, 0, 0, w, h);
            const found = jsQR(ctx.getImageData(0, 0, w, h).data, w, h);
            if (found?.data) {
              try {
                const u = new URL(found.data);
                const t = Number(u.searchParams.get("t")), code = u.searchParams.get("c");
                if (/\/attend\//.test(u.pathname) && t && code) { stop = true; onCode({ slot: t, code, shopPath: u.pathname }); return; }
              } catch {}
            }
          }
          raf = requestAnimationFrame(tick);
        };
        tick();
      } catch { setErr(tr("Camera not allowed. Allow the camera for this website, or scan the QR with your phone's camera app.")); }
    })();
    return () => { stop = true; cancelAnimationFrame(raf); stream?.getTracks().forEach((t) => t.stop()); };
  }, [onCode, tr]);
  return (
    <div className="att-scan" role="dialog" aria-modal="true" aria-label={tr("Scan the attendance QR")}>
      <button type="button" className="att-qr-close" onClick={onClose} aria-label={tr("Close")}><X size={28} /></button>
      <p>{tr("Point at the attendance QR on the counter screen")}</p>
      {err ? <p className="err">{err}</p> : <video ref={video} muted playsInline />}
    </div>
  );
}

function MyAttendance({ shop }) {
  const tr = useTr();
  const [d, setD] = useState(null);
  const [scan, setScan] = useState(null); // "in" | "out"
  const scanRef = useRef(null);
  useEffect(() => { scanRef.current = scan; }, [scan]);
  const [res, setRes] = useState(null);
  const [busy, setBusy] = useState(false);
  const [showQr, setShowQr] = useState(false);
  const load = useCallback(async () => {
    const r = await fetch(`/api/shops/${shop.id}/attendance?view=mine`, { headers: { Authorization: `Bearer ${await token()}` }, cache: "no-store" });
    const j = await r.json().catch(() => ({}));
    setD(r.ok ? j : { error: j.error || tr("Could not load") });
  }, [shop.id, tr]);
  useEffect(() => { load(); }, [load]);

  const post = useCallback(async (body) => {
    setBusy(true);
    const r = await fetch(`/api/shops/${shop.id}/attendance`, { method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${await token()}` }, body: JSON.stringify(body) }).catch(() => null);
    const j = await r?.json().catch(() => ({}));
    setBusy(false);
    if (!r?.ok) { setRes({ err: j?.error || tr("No internet. Please try again.") }); return; }
    setRes({ ...j, body });
    load();
  }, [shop.id, load, tr]);
  const onCode = useCallback(({ slot, code, shopPath }) => {
    const action = scanRef.current;
    setScan(null);
    if (!shopPath.endsWith(shop.id)) setRes({ err: tr("This QR is for another shop.") });
    else post({ slot, code, action });
  }, [post, shop.id, tr]);

  if (!d) return <div className="card"><p className="muted">{tr("Loading…")}</p></div>;
  if (d.error) return <div className="card"><p className="err">{tr(d.error)}</p></div>;
  const working = d.today && !d.today.out_at;
  return (
    <div style={{ display: "grid", gap: 16 }}>
      <section className="card" style={{ display: "grid", gap: 12, textAlign: "center" }}>
        <div style={{ fontSize: 52 }} aria-hidden="true">{working ? "🟢" : d.today?.out_at ? "👋" : "🕘"}</div>
        {working && <h2 style={{ margin: 0 }}>{tr("At work since {t}", { t: clock(d.today.in_at) })}</h2>}
        {!d.today && <h2 style={{ margin: 0 }}>{tr("Not marked yet today")}</h2>}
        {d.today?.out_at && <h2 style={{ margin: 0 }}>{tr("Done for today: {a} – {b}", { a: clock(d.today.in_at), b: clock(d.today.out_at) })}</h2>}
        {(d.shiftStart || d.shiftEnd) && <p className="muted" style={{ margin: 0 }}>{tr("Your shift: {a} – {b}", { a: d.shiftStart || "—", b: d.shiftEnd || "—" })}</p>}
        {d.why === "tooEarly" && <p className="muted" style={{ margin: 0 }}>{tr("Entry opens at {t}.", { t: d.opensAt })}</p>}
        {d.why === "shiftOver" && <p className="muted" style={{ margin: 0 }}>{tr("Today's shift is over.")}</p>}
        {res?.confirmEarly ? (
          <div className="ad-notice tone-warn" style={{ display: "grid", gap: 10 }}>
            <b>{tr("Your shift ends at {t}. If you leave now, today will NOT be counted.", { t: res.endsAt })}</b>
            <div className="row" style={{ gap: 8, justifyContent: "center" }}>
              <button type="button" className="btn" onClick={() => setRes(null)}>{tr("Stay")}</button>
              <button type="button" className="btn btn-red" disabled={busy} onClick={() => post({ ...res.body, early: true })}>{tr("Leave anyway")}</button>
            </div>
          </div>
        ) : (
          <>
            {d.canIn && <button type="button" className="btn btn-red" style={{ minHeight: 56, fontSize: 19 }} disabled={busy} onClick={() => { setRes(null); setScan("in"); }}><ScanLine size={22} /> {tr("Mark entry (scan QR)")}</button>}
            {d.canOut && (d.onBreak
              ? <button type="button" className="btn btn-ok" style={{ minHeight: 52, fontSize: 18 }} disabled={busy} onClick={() => post({ action: "back" })}>✅ {tr("Back from break")}</button>
              : <button type="button" className="btn" style={{ minHeight: 52, fontSize: 18 }} disabled={busy} onClick={() => post({ action: "break" })}>🍱 {tr("Going on break (lunch / tea)")}</button>)}
            {d.onBreak && <p className="muted" style={{ margin: 0 }}>{tr("On break since {t}", { t: clock(d.today.breaks[d.today.breaks.length - 1].from) })}</p>}
            {d.canOut && <button type="button" className="btn btn-red" style={{ minHeight: 56, fontSize: 19 }} disabled={busy} onClick={() => { setRes(null); setScan("out"); }}><ScanLine size={22} /> {tr("Mark exit (scan QR)")}</button>}
          </>
        )}
        {res?.done === "in" && <p className="okmsg" role="status" style={{ margin: 0 }}>✅ {tr("Entry marked at {t}", { t: clock(res.at) })}</p>}
        {res?.done === "out" && <p className="okmsg" role="status" style={{ margin: 0 }}>👋 {res.early ? tr("Exit marked early. Today is not counted.") : tr("Exit marked at {t}", { t: clock(res.at) })}</p>}
        {res?.refused && <p className="err" role="alert" style={{ margin: 0 }}>{tr("Not marked. Check the time and try again.")}</p>}
        {res?.err && <p className="err" role="alert" style={{ margin: 0 }}>{tr(res.err)}</p>}
        <p className="muted" style={{ margin: 0, fontSize: 13 }}>{tr("You must be at the shop: scan the QR shown on the counter screen (owner or manager: Staff → Show attendance QR).")}</p>
      </section>
      {shop.role === "manager" && (
        <section className="card" style={{ display: "flex", flexWrap: "wrap", gap: 10, alignItems: "center", justifyContent: "space-between" }}>
          <span className="muted">{tr("Manager: show the QR on the counter screen so staff can scan it.")}</span>
          <button type="button" className="btn btn-red" onClick={() => setShowQr(true)}><QrCode size={18} /> {tr("Show attendance QR on this screen")}</button>
        </section>
      )}
      {showQr && <CounterQr shopId={shop.id} onClose={() => { setShowQr(false); load(); }} />}
      {scan && <Scanner onCode={onCode} onClose={() => setScan(null)} />}
      <section className="card" style={{ display: "grid", gap: 10 }}>
        <h3 style={{ margin: 0 }}>{tr("This month")} · {tr("{n} days counted", { n: d.daysCounted })}</h3>
        {d.month.length === 0 ? <p className="muted" style={{ margin: 0 }}>{tr("No attendance this month.")}</p> : (
          <div className="table-scroll"><table className="ad-table">
            <thead><tr><th>{tr("Day")}</th><th>{tr("In")}</th><th>{tr("Out")}</th><th>{tr("Hours")}</th></tr></thead>
            <tbody>{d.month.map((r) => (
              <tr key={r.id}><td>{dayName(r.day)}</td><td>{clock(r.in_at)}{r.late ? <div className="err" style={{ fontSize: 12 }}>{tr("Late {n} min", { n: r.late })}</div> : null}</td>
                <td>{r.out_at ? clock(r.out_at) : tr("Working")}{r.left_early ? <div className="err" style={{ fontSize: 12 }}>{tr("Left early: not counted")}</div> : null}</td><td>{hm(r.minutes)}</td></tr>
            ))}</tbody>
          </table></div>
        )}
      </section>
    </div>
  );
}

export default function AttendancePage({ params }) {
  const { shopId } = use(params);
  return <ShopFrame shopId={shopId} page="attendance">{(shop) => <MyAttendance shop={shop} />}</ShopFrame>;
}
