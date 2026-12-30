"use client";
import { useCallback, useEffect, useRef, useState } from "react";

const LOCALE = { en: "en-IN", te: "te-IN", hi: "hi-IN" };
// Voice search with the phone's own speech recognition (Chrome on Android, Safari on iPhone). No sound leaves
// Paytoken's servers: the phone's browser does it. Returns supported=false where the phone can't.
export function useVoice(lang, onText) {
  const [supported, setSupported] = useState(false);
  const [listening, setListening] = useState(false);
  const [failed, setFailed] = useState(false);
  const rec = useRef(null);
  const cb = useRef(onText);
  cb.current = onText;
  useEffect(() => { setSupported(typeof window !== "undefined" && !!(window.SpeechRecognition || window.webkitSpeechRecognition)); }, []);
  useEffect(() => () => { try { rec.current?.abort(); } catch {} }, []);
  const start = useCallback(() => {
    const SR = typeof window !== "undefined" && (window.SpeechRecognition || window.webkitSpeechRecognition);
    if (!SR) return;
    try { rec.current?.abort(); } catch {}
    const r = new SR();
    r.lang = LOCALE[lang] || "en-IN";
    r.interimResults = true;
    r.maxAlternatives = 1;
    let heard = false;
    r.onresult = (e) => {
      const text = Array.from(e.results).map((x) => x[0]?.transcript || "").join(" ").trim();
      if (text) { heard = true; cb.current(text.slice(0, 60)); }
    };
    r.onerror = () => { setFailed(true); setListening(false); };
    r.onend = () => { setListening(false); if (!heard) setFailed(true); };
    rec.current = r;
    setFailed(false); setListening(true);
    try { r.start(); } catch { setListening(false); setFailed(true); }
  }, [lang]);
  const stop = useCallback(() => { try { rec.current?.stop(); } catch {} setListening(false); }, []);
  return { supported, listening, failed, start, stop };
}
