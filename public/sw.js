// Paytoken: shows "your order is ready" alerts on the customer's phone, even with the screen locked.
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));
self.addEventListener("push", (e) => {
  let d = {};
  try { d = e.data ? e.data.json() : {}; } catch { d = { title: "Paytoken", body: e.data ? e.data.text() : "" }; }
  e.waitUntil(self.registration.showNotification(d.title || "Your order is ready", {
    body: d.body || "", tag: d.tag || "paytoken", renotify: true, requireInteraction: true,
    vibrate: [400, 150, 400, 150, 800], icon: "/brand/icon-192.png", badge: "/brand/icon-192.png", data: { url: d.url || "/" },
  }));
});
self.addEventListener("notificationclick", (e) => {
  e.notification.close();
  const url = e.notification.data?.url || "/";
  e.waitUntil((async () => {
    const all = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    for (const c of all) { if (c.url === url && "focus" in c) return c.focus(); }
    return self.clients.openWindow(url);
  })());
});

// The browser can rotate or expire the push sign-up. Renew it at once with the same key; the app then
// sends the new address to the server the next time it opens (AlertKeeper), so alerts don't stop.
self.addEventListener("pushsubscriptionchange", (e) => {
  e.waitUntil((async () => {
    try {
      const key = e.oldSubscription?.options?.applicationServerKey;
      const opts = key ? { userVisibleOnly: true, applicationServerKey: key } : null;
      if (!opts) { const r = await fetch("/api/push/key"); const j = await r.json(); if (!j.key) return; }
      const sub = await self.registration.pushManager.subscribe(opts || { userVisibleOnly: true, applicationServerKey: await keyFromServer() });
      const all = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
      for (const c of all) c.postMessage({ type: "push-renewed", endpoint: sub.endpoint });
    } catch {}
  })());
});
async function keyFromServer() {
  const r = await fetch("/api/push/key"); const j = await r.json();
  const b = (j.key || "").replace(/-/g, "+").replace(/_/g, "/"); const raw = atob(b + "=".repeat((4 - (b.length % 4)) % 4));
  return Uint8Array.from(raw, (ch) => ch.charCodeAt(0));
}
