"use client";
import { useEffect, useState } from "react";
import { supabaseBrowser } from "@/lib/supabaseBrowser";
import { getPushSub, pushSupported, inAppBrowser } from "@/lib/pushClient";
import { useTr } from "@/components/owner/OwnerShell";

const isIos = () => typeof navigator !== "undefined" && /iPhone|iPad|iPod/i.test(navigator.userAgent);
const installed = () => typeof window !== "undefined" && (window.matchMedia?.("(display-mode: standalone)").matches || window.navigator.standalone === true);
const deviceName = () => {
  const ua = navigator.userAgent;
  const m = ua.match(/Android [\d.]+; ([^;)]+)/);
  return (m ? m[1] : /iPhone/.test(ua) ? "iPhone" : /Windows/.test(ua) ? "Windows PC" : /Mac/.test(ua) ? "Mac" : "Phone").slice(0, 60);
};

// "🔔 Order alerts": this phone rings for every new paid order, even when the screen is locked or the app is closed.
export default function OrderAlerts({ shop }) {
  const tr = useTr();
  const [state, setState] = useState("checking"); // checking | off | on | blocked | ios | inapp | unsupported
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState(null);

  useEffect(() => {
    (async () => {
      if (inAppBrowser()) return setState("inapp");
      if (isIos() && !installed()) return setState("ios");
      if (!pushSupported()) return setState("unsupported");
      if (Notification.permission === "denied") return setState("blocked");
      try {
        const reg = await navigator.serviceWorker.getRegistration("/");
        const sub = await reg?.pushManager.getSubscription();
        const saved = localStorage.getItem(`pt_alerts_${shop.id}`);
        if (sub && saved && saved !== sub.endpoint && Notification.permission === "granted") {
          // The phone's push address changed: register the new one right away (no tap needed).
          try { await call("POST", { sub: sub.toJSON(), device: deviceName(), test: false }); localStorage.setItem(`pt_alerts_${shop.id}`, sub.endpoint); return setState("on"); } catch {}
        }
        if (!sub && saved && Notification.permission === "granted") {
          const fresh = await getPushSub({ ask: false, timeoutMs: 8000 }).catch(() => null);
          if (fresh) { try { await call("POST", { sub: fresh, device: deviceName(), test: false }); localStorage.setItem(`pt_alerts_${shop.id}`, fresh.endpoint); return setState("on"); } catch {} }
        }
        setState(sub && saved === sub.endpoint ? "on" : "off");
      } catch { setState("off"); }
    })();
  }, [shop.id]);

  const call = async (method, body) => {
    const { data } = await supabaseBrowser().auth.getSession();
    const r = await fetch(`/api/shops/${shop.id}/alerts`, { method, headers: { "Content-Type": "application/json", Authorization: `Bearer ${data.session?.access_token || ""}` }, body: JSON.stringify(body) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(j.error || "Could not turn on alerts. Please try again.");
    return j;
  };
  const turnOn = async (test = true) => {
    setBusy(true); setMsg(null);
    try {
      const sub = await getPushSub({ ask: true, timeoutMs: 20000 });
      if (!sub) { setState(Notification.permission === "denied" ? "blocked" : "off"); throw new Error("Please tap Allow when the phone asks about notifications."); }
      const j = await call("POST", { sub, device: deviceName(), test });
      localStorage.setItem(`pt_alerts_${shop.id}`, sub.endpoint);
      setState("on");
      setMsg(j.testFailed
        ? { ok: false, text: tr("Alerts are saved, but the test didn't reach this phone. Check that notifications are allowed for Chrome, then tap Send test alert.") }
        : { ok: true, text: tr("Done. A test alert was sent. Lock the phone and place a test order to check.") });
    } catch (e) { setMsg({ ok: false, text: tr(e.message) }); }
    setBusy(false);
  };
  const turnOff = async () => {
    setBusy(true); setMsg(null);
    try {
      const reg = await navigator.serviceWorker.getRegistration("/");
      const sub = await reg?.pushManager.getSubscription();
      if (sub) await call("DELETE", { endpoint: sub.endpoint });
      localStorage.removeItem(`pt_alerts_${shop.id}`);
      setState("off");
    } catch (e) { setMsg({ ok: false, text: tr(e.message) }); }
    setBusy(false);
  };

  if (state === "checking") return null;
  return (
    <div className={`card order-alerts ${state}`}>
      {state === "on" ? (
        <>
          <span>✅ <strong>{tr("Order alerts are ON for this phone")}</strong> · {tr("it rings for every new paid order, even when locked.")}</span>
          <span className="row" style={{ gap: 8 }}>
            <button type="button" className="btn-soft" disabled={busy} onClick={() => turnOn(true)}>{tr("Send test alert")}</button>
            <button type="button" className="btn-soft" disabled={busy} onClick={turnOff}>{tr("Turn off")}</button>
          </span>
        </>
      ) : state === "off" ? (
        <>
          <span>🔔 <strong>{tr("Get order alerts on this phone")}</strong> · {tr("rings for every new paid order, even when the phone is locked or the app is closed.")}</span>
          <button type="button" className="btn-red order-alerts-btn" disabled={busy} onClick={() => turnOn(true)}>{busy ? tr("Please wait…") : tr("Turn on order alerts")}</button>
        </>
      ) : state === "blocked" ? (
        <span>🔕 <strong>{tr("Notifications are blocked for this site.")}</strong> {tr("Tap the lock icon next to the address → Notifications → Allow, then reload this page.")}</span>
      ) : state === "ios" ? (
        <span>📱 <strong>{tr("On iPhone, alerts need the app on your home screen.")}</strong> {tr("Tap Share → Add to Home Screen, open Paytoken from the new icon, then turn on alerts here.")}</span>
      ) : state === "inapp" ? (
        <span>🌐 <strong>{tr("Open this page in Chrome to get order alerts.")}</strong></span>
      ) : (
        <span>⚠️ {tr("This browser can't show order alerts. Please use Chrome.")}</span>
      )}
      {msg && <p className={msg.ok ? "okmsg" : "err"} role="status" style={{ margin: 0 }}>{msg.text}</p>}
      {state === "on" && <p className="ad-muted" style={{ margin: 0, fontSize: 13 }}>{tr("Tip: in phone Settings → Apps → Chrome, allow notifications with sound and turn off battery saver for Chrome, so alerts are never delayed.")}</p>}
    </div>
  );
}
