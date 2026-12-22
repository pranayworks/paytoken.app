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
