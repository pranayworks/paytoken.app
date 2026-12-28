"use client";
import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";

const MINE = process.env.NEXT_PUBLIC_BUILD_ID || "dev";
const EVERY = 5 * 60 * 1000;
const TEXT = {
  en: ["Paytoken has a new update.", "Refresh now"],
  te: ["Paytokenలో కొత్త అప్‌డేట్ వచ్చింది.", "ఇప్పుడే రిఫ్రెష్ చేయండి"],
  hi: ["Paytoken में नया अपडेट आया है।", "अभी रिफ़्रेश करें"],
};

// Keeps every open screen on the latest version after an update goes live.
// Owner and admin pages refresh by themselves the moment they're not being looked at.
// The Live orders screen and customer pages only show a "Refresh" button, so nothing is interrupted
// (an order being paid, a cart, or the order sound, which needs a tap after a refresh).
export default function UpdateWatcher() {
  const path = usePathname() || "";
  const [ready, setReady] = useState(false);
  const quiet = (path.startsWith("/dashboard") || path.startsWith("/admin")) && !path.endsWith("/kot");

  useEffect(() => {
    if (MINE === "dev") return;
    let stop = false;
    const check = async () => {
      if (stop || !navigator.onLine) return;
      try {
        const r = await fetch("/api/version", { cache: "no-store" });
        const { v } = await r.json();
        if (v && v !== "dev" && v !== MINE) setReady(true);
      } catch {}
    };
    check();
    const t = setInterval(check, EVERY);
    const onShow = () => { if (document.visibilityState === "visible") check(); };
    document.addEventListener("visibilitychange", onShow);
    window.addEventListener("online", check);
    return () => { stop = true; clearInterval(t); document.removeEventListener("visibilitychange", onShow); window.removeEventListener("online", check); };
  }, []);

  // A page opened before an update can fail to load its next part: reload once to get the new version.
  useEffect(() => {
    // Reload once (per new version) so the page comes back instead of staying blank.
    const reloadOnce = (tag) => {
      try { if (sessionStorage.getItem("pt_chunk_reload") === tag) return; sessionStorage.setItem("pt_chunk_reload", tag); } catch {}
      window.location.reload();
    };
    const onErr = async (e) => {
      const m = String(e?.message || e?.reason?.message || e?.error?.message || "");
      if (/ChunkLoadError|Loading chunk|Failed to fetch dynamically imported module/i.test(m)) return reloadOnce("chunk");
      // Any other crash right after an update ("e[o] is not a function"): if a newer version is live, load it.
      if (MINE === "dev") return;
      try {
        const r = await fetch("/api/version", { cache: "no-store" });
        const { v } = await r.json();
        if (v && v !== "dev" && v !== MINE) reloadOnce(v);
      } catch {}
    };
    window.addEventListener("error", onErr);
    window.addEventListener("unhandledrejection", onErr);
    return () => { window.removeEventListener("error", onErr); window.removeEventListener("unhandledrejection", onErr); };
  }, []);

  // Owner and admin pages: update when the person comes back to the tab, never while it is in the
  // background (Chrome pauses background tabs, and a reload there could freeze half-way as a blank dark page).
  useEffect(() => {
    if (!ready || !quiet) return;
    const go = () => { if (document.visibilityState === "visible") window.location.reload(); };
    document.addEventListener("visibilitychange", go);
    return () => document.removeEventListener("visibilitychange", go);
  }, [ready, quiet]);

  if (!ready) return null;
  let lang = "en";
  try { const v = localStorage.getItem("pt_owner_lang"); if (v === "te" || v === "hi") lang = v; } catch {}
  const [msg, btn] = TEXT[lang];
  return (
    <div className="pt-update no-print" role="status">
      <span>✨ {msg}</span>
      <button type="button" onClick={() => window.location.reload()}>{btn}</button>
    </div>
  );
}
