"use client";
import { useEffect, useRef, useState } from "react";
import { inAppBrowser, chromeLink } from "@/lib/pushClient";

const b64 = (s) => { const p = "=".repeat((4 - (s.length % 4)) % 4); const raw = atob((s + p).replace(/-/g, "+").replace(/_/g, "/")); return Uint8Array.from([...raw].map((c) => c.charCodeAt(0))); };

// "Alert me when ready": a phone notification that rings and buzzes even with the screen locked (web push),
// plus sound and vibration while the page is open.
export default function ReadyAlert({ orderId, code, t, alreadyOn = false }) {
  const key = `pt_alert_${orderId}`;
  const [state, setState] = useState("off"); // off | busy | on | open (works only while open) | blocked
  const [inApp, setInApp] = useState(false);
  useEffect(() => {
    setInApp(inAppBrowser());
    if (alreadyOn) return setState("on"); // allowed when they tapped Pay
    try { if (localStorage.getItem(key)) setState(localStorage.getItem(key)); } catch {}
  }, [key, alreadyOn]);
  const save = (v) => { setState(v); try { localStorage.setItem(key, v); } catch {} };
  // Alerts were allowed on this phone before (at a Pay tap), but this order went without waiting for them:
  // turn them on now by themselves, no tap and no question.
  const auto = useRef(false);
  useEffect(() => {
    if (alreadyOn || auto.current) return;
    try {
      if (localStorage.getItem(key) || localStorage.getItem("pt_alert_auto") !== "1" || Notification.permission !== "granted") return;
    } catch { return; }
    auto.current = true;
    turnOn();
  }); // eslint-disable-line react-hooks/exhaustive-deps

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

  // Instagram / Facebook's own browser can't show alerts: send them to Chrome, keeping this token page.
  if (inApp && state !== "on") return (
    <div className="alert-off" role="status">
      🔕 {t.alertInApp}
      <a className="btn-ok alert-btn" style={{ display: "flex", justifyContent: "center", alignItems: "center", textDecoration: "none", marginTop: 8 }} href={chromeLink(window.location.href)}>{t.openChrome}</a>
    </div>
  );
  if (state === "on") return <p className="alert-on" role="status">🔔 {t.alertOn}</p>;
  if (state === "open") return <p className="alert-on" role="status">🔔 {t.alertOpen}</p>;
  if (state === "blocked") return <p className="alert-off" role="status">🔕 {t.alertBlocked}</p>;
  return (
    <button type="button" className="btn-ok alert-btn" onClick={turnOn} disabled={state === "busy"}>
      🔔 {t.alertMe}
    </button>
  );
}
