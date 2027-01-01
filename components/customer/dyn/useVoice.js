"use client";
import { useCallback, useEffect, useRef, useState } from "react";

// Voice search with the phone's own speech recognition (Chrome on Android, Safari on iPhone). No sound leaves
// Paytoken's servers: the phone's browser does it. Returns supported=false where the phone can't.
// Always listens in Indian English: menu item names are written in English letters, and Indian English
// recognition writes "chai", "samosa", "idli" that way too. (Telugu/Hindi recognition would write them in
// Telugu/Hindi script, which never matches the menu.)
const LISTEN_MS = 8000; // stop by itself after 8 seconds, so the mic never stays stuck "listening"

export const cleanSpoken = (text) => String(text || "").toLowerCase().replace(/[.,!?;:"'()]/g, " ").replace(/\s+/g, " ").trim().slice(0, 60);

export function useVoice(lang, onText) {
  const [supported, setSupported] = useState(false);
  const [listening, setListening] = useState(false);
  const [failed, setFailed] = useState(""); // "" | "none" (heard nothing) | "blocked" (mic not allowed)
  const rec = useRef(null);
  const timer = useRef(null);
  const cb = useRef(onText);
  cb.current = onText;
  useEffect(() => { setSupported(typeof window !== "undefined" && !!(window.SpeechRecognition || window.webkitSpeechRecognition)); }, []);
  useEffect(() => () => { clearTimeout(timer.current); try { rec.current?.abort(); } catch {} }, []);
  const start = useCallback(() => {
    const SR = typeof window !== "undefined" && (window.SpeechRecognition || window.webkitSpeechRecognition);
    if (!SR) return;
    // End any earlier session first. Its late "end"/"error" events are ignored below, so they can't cancel this one.
    const old = rec.current; rec.current = null;
    try { old?.abort(); } catch {}
    clearTimeout(timer.current);
    const r = new SR();
    r.lang = "en-IN";
    r.interimResults = true;
    r.continuous = false;
    r.maxAlternatives = 1;
    let heard = false;
    const mine = () => rec.current === r;
    r.onresult = (e) => {
      if (!mine()) return;
      const text = cleanSpoken(Array.from(e.results).map((x) => x[0]?.transcript || "").join(" "));
      if (text) { heard = true; cb.current(text); }
    };
    r.onerror = (e) => {
      if (!mine()) return;
      if (e?.error === "aborted") return; // we stopped it ourselves: not a failure
      if (e?.error === "not-allowed" || e?.error === "service-not-allowed" || e?.error === "audio-capture") setFailed("blocked");
      else if (!heard) setFailed("none");
    };
    r.onend = () => {
      if (!mine()) return;
      clearTimeout(timer.current);
      rec.current = null;
      setListening(false);
      setFailed((f) => f || (heard ? "" : "none"));
    };
    rec.current = r;
    setFailed(""); setListening(true);
    try { r.start(); } catch { rec.current = null; setListening(false); setFailed("none"); return; }
    timer.current = setTimeout(() => { if (mine()) try { r.stop(); } catch {} }, LISTEN_MS);
  }, []);
  const stop = useCallback(() => {
    clearTimeout(timer.current);
    const r = rec.current; rec.current = null;
    try { r?.stop(); } catch {}
    setListening(false);
  }, []);
  return { supported, listening, failed, start, stop };
}
