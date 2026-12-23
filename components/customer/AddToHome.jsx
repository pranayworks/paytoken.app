"use client";
import { useEffect, useState } from "react";

// After paying: "Add this shop to your home screen". Next time: tap the icon → "Same as last time" → PIN. No QR needed.
let deferred = null;
if (typeof window !== "undefined") window.addEventListener("beforeinstallprompt", (e) => { e.preventDefault(); deferred = e; });

export default function AddToHome({ t }) {
  const [mode, setMode] = useState(""); // "" | "android" | "ios" | "done"
  useEffect(() => {
    try { if (window.matchMedia("(display-mode: standalone)").matches || localStorage.getItem("pt_a2hs_done")) return; } catch {}
    const ios = /iPhone|iPad/i.test(navigator.userAgent);
    if (ios) return setMode("ios");
    const check = () => deferred && setMode("android");
    check();
    const on = () => setTimeout(check, 0);
    window.addEventListener("beforeinstallprompt", on);
    return () => window.removeEventListener("beforeinstallprompt", on);
  }, []);
  if (!mode || mode === "done") return null;
  const add = async () => {
    if (!deferred) return;
    deferred.prompt();
    const r = await deferred.userChoice.catch(() => null);
    deferred = null;
    try { localStorage.setItem("pt_a2hs_done", "1"); } catch {}
    setMode(r?.outcome === "accepted" ? "done" : "");
  };
  return (
    <div className="a2hs">
      <b>📲 {t.a2hsTitle}</b>
      <span>{mode === "ios" ? t.a2hsIos : t.a2hsWhy}</span>
      {mode === "android" && <button type="button" className="btn-tur" onClick={add}>{t.a2hsBtn}</button>}
    </div>
  );
}
