"use client";
import { useEffect } from "react";
import { supabaseBrowser } from "@/lib/supabaseBrowser";
import { getPushSub, pushSupported } from "@/lib/pushClient";

// Keeps order alerts alive on a staff phone that turned them on: every time any shop page opens (and when the
// app comes back to the screen), it re-registers this phone's current push address with the server. If the
// phone's browser rotated it, or the server dropped it, alerts start working again by themselves.
export default function AlertKeeper({ shopId }) {
  useEffect(() => {
    if (!pushSupported() || Notification.permission !== "granted") return;
    let wanted = false;
    try { wanted = !!localStorage.getItem(`pt_alerts_${shopId}`); } catch {}
    if (!wanted) return;
    const refresh = async () => {
      try {
        const last = Number(localStorage.getItem(`pt_alerts_seen_${shopId}`) || 0);
        if (Date.now() - last < 10 * 60000) return; // at most every 10 minutes
        const sub = await getPushSub({ ask: false, timeoutMs: 8000 });
        if (!sub) return;
        const { data } = await supabaseBrowser().auth.getSession();
        if (!data.session) return;
        const ua = navigator.userAgent, m = ua.match(/Android [\d.]+; ([^;)]+)/);
        const r = await fetch(`/api/shops/${shopId}/alerts`, { method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${data.session.access_token}` },
          body: JSON.stringify({ sub, device: (m ? m[1] : /iPhone/.test(ua) ? "iPhone" : "Phone").slice(0, 60), test: false }) });
        if (r.ok) { localStorage.setItem(`pt_alerts_${shopId}`, sub.endpoint); localStorage.setItem(`pt_alerts_seen_${shopId}`, String(Date.now())); }
      } catch {}
    };
    refresh();
    const onShow = () => { if (document.visibilityState === "visible") refresh(); };
    document.addEventListener("visibilitychange", onShow);
    return () => document.removeEventListener("visibilitychange", onShow);
  }, [shopId]);
  return null;
}
