"use client";
import { useEffect, useState } from "react";

const b64 = (s) => { const p = "=".repeat((4 - (s.length % 4)) % 4); const raw = atob((s + p).replace(/-/g, "+").replace(/_/g, "/")); return Uint8Array.from([...raw].map((c) => c.charCodeAt(0))); };

// "Alert me when ready": a phone notification that rings and buzzes even with the screen locked (web push),
// plus sound and vibration while the page is open.
export default function ReadyAlert({ orderId, code, t }) {
  const key = `pt_alert_${orderId}`;
  const [state, setState] = useState("off"); // off | busy | on | open (works only while open) | blocked
  useEffect(() => { try { if (localStorage.getItem(key)) setState(localStorage.getItem(key)); } catch {} }, [key]);
  const save = (v) => { setState(v); try { localStorage.setItem(key, v); } catch {} };

  const turnOn = async () => {
    setState("busy");
    // Unlock sound now (phones only play sound after a tap), so the chime can play later.
    try { const ctx = new AudioContext(); const o = ctx.createOscillator(); const g = ctx.createGain(); g.gain.value = 0.001; o.connect(g); g.connect(ctx.destination); o.start(); o.stop(ctx.currentTime + 0.05); } catch {}
    try { navigator.vibrate?.(80); } catch {}
    const canPush = "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
    if (!canPush) return save("open");
    try {
      const perm = await Notification.requestPermission();
      if (perm !== "granted") return save(perm === "denied" ? "blocked" : "open");
      const reg = await navigator.serviceWorker.register("/sw.js");
      await navigator.serviceWorker.ready;
      const kr = await fetch("/api/push/key");
      if (!kr.ok) return save("open");
      const { key: pub } = await kr.json();
      const sub = (await reg.pushManager.getSubscription()) || (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64(pub) }));
      const r = await fetch(`/api/orders/${orderId}/push`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ code, sub: sub.toJSON() }) });
      save(r.ok ? "on" : "open");
    } catch { save("open"); }
  };

  if (state === "on") return <p className="alert-on" role="status">🔔 {t.alertOn}</p>;
  if (state === "open") return <p className="alert-on" role="status">🔔 {t.alertOpen}</p>;
  if (state === "blocked") return <p className="alert-off" role="status">🔕 {t.alertBlocked}</p>;
  return (
    <button type="button" className="btn-ok alert-btn" onClick={turnOn} disabled={state === "busy"}>
      🔔 {t.alertMe}
    </button>
  );
}
