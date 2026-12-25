"use client";
// Browser side of "ready" alerts. Asked for on the "Pay" tap (a tap the customer makes anyway), so the alert reaches
// them later even if they switch to Instagram/WhatsApp or lock the phone. Never blocks paying for more than a few seconds.
const b64 = (s) => { const p = "=".repeat((4 - (s.length % 4)) % 4); const raw = atob((s + p).replace(/-/g, "+").replace(/_/g, "/")); return Uint8Array.from([...raw].map((c) => c.charCodeAt(0))); };

export const pushSupported = () => typeof window !== "undefined" && "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
// Instagram / Facebook built-in browsers can't receive alerts: the customer has to open the page in Chrome.
export const inAppBrowser = () => typeof navigator !== "undefined" && /Instagram|FBAN|FBAV|FB_IAB|Line\//i.test(navigator.userAgent);

export async function getPushSub({ ask = true, timeoutMs = 8000 } = {}) {
  if (!pushSupported() || inAppBrowser()) return null;
  const work = (async () => {
    if (Notification.permission === "denied") return null;
    if (Notification.permission !== "granted") {
      if (!ask) return null;
      const p = await Notification.requestPermission();
      if (p !== "granted") return null;
    }
    const reg = await navigator.serviceWorker.register("/sw.js");
    await navigator.serviceWorker.ready;
    const kr = await fetch("/api/push/key");
    if (!kr.ok) return null;
    const { key } = await kr.json();
    const sub = (await reg.pushManager.getSubscription()) || (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64(key) }));
    return sub.toJSON();
  })().catch(() => null);
  return Promise.race([work, new Promise((r) => setTimeout(() => r(null), timeoutMs))]);
}

// Opens this same page in Chrome (Android) from an in-app browser.
export const chromeLink = (url) => {
  const u = new URL(url);
  return `intent://${u.host}${u.pathname}${u.search}#Intent;scheme=https;package=com.android.chrome;S.browser_fallback_url=${encodeURIComponent(url)};end`;
};
