"use client";
import { useEffect } from "react";

// The shop's chosen look (Settings → Customer menu → Dark premium look) on the customer's pages.
// A customer's own 🌙/☀️ choice on this phone always wins. When they leave the shop's pages, the old look comes back.
// force (the preview phone on our website): always the shop's look, whatever this browser chose before.
export function useShopTheme(ready, dark, force = false) {
  useEffect(() => {
    if (!ready) return;
    let mine = null;
    try { mine = force ? null : localStorage.getItem("pt_theme"); } catch {}
    if (mine) return;
    const html = document.documentElement;
    const had = { dark: html.classList.contains("pt-dark"), light: html.classList.contains("pt-light") };
    html.classList.toggle("pt-dark", dark);
    html.classList.toggle("pt-light", !dark);
    return () => {
      if (window.location.pathname.startsWith("/s/")) return; // still in this shop (menu → token page): keep the look
      html.classList.toggle("pt-dark", had.dark);
      html.classList.toggle("pt-light", had.light);
    };
  }, [ready, dark, force]);
}
