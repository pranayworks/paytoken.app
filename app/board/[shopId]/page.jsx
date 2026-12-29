"use client";
import { use, useEffect, useRef, useState } from "react";

// "Now serving": put this on any old phone, tablet or TV at the counter. Ready tokens show big, with a chime
// and the number spoken out loud. Tap once to start (screens only allow sound after a tap).
export default function Board({ params }) {
  const { shopId } = use(params);
  const [d, setD] = useState(null);
  const [started, setStarted] = useState(false);
  const [fresh, setFresh] = useState([]);
  // Voice language for "Token 14 ready" (saved on this screen). Telugu / Hindi use the phone's voice for that
  // language when it has one, else the words are read by the English voice.
  const [lang, setLang] = useState("en");
  const langRef = useRef("en");
  useEffect(() => { try { const l = localStorage.getItem("pt_board_lang"); if (["en", "te", "hi"].includes(l)) { setLang(l); langRef.current = l; } } catch {} }, []);
  const pickLang = (l) => { setLang(l); langRef.current = l; try { localStorage.setItem("pt_board_lang", l); } catch {} };
  const seen = useRef(null);
  const ctx = useRef(null);

  useEffect(() => {
    let stop = false;
    const load = async () => {
      try {
        const r = await fetch(`/api/shops/${shopId}/board`, { cache: "no-store" });
        if (r.ok && !stop) {
          const j = await r.json();
          setD(j);
          const now = new Set(j.ready);
          if (seen.current) {
            const added = j.ready.filter((t) => !seen.current.has(t));
            if (added.length) { setFresh(added); announce(added); setTimeout(() => setFresh([]), 8000); }
          }
          seen.current = now;
        }
      } catch {}
      if (!stop) setTimeout(load, 4000);
    };
    load();
    return () => { stop = true; };
  }, [shopId]); // eslint-disable-line react-hooks/exhaustive-deps

  const announce = (tokens) => {
    if (!ctx.current) return;
    try {
      const c = ctx.current;
      [0, 0.22, 0.44].forEach((at, i) => { const o = c.createOscillator(); const g = c.createGain(); g.gain.value = 0.25; o.frequency.value = [660, 880, 1100][i]; o.connect(g); g.connect(c.destination); o.start(c.currentTime + at); o.stop(c.currentTime + at + 0.18); });
    } catch {}
    try {
      const l = langRef.current;
      const list = tokens.join(", ");
      const text = l === "te" ? `టోకెన్ ${list} రెడీ` : l === "hi" ? `टोकन ${list} तैयार है` : `Token ${list} ready`;
      const code = l === "te" ? "te-IN" : l === "hi" ? "hi-IN" : "en-IN";
      const voices = speechSynthesis.getVoices();
      const v = voices.find((x) => x.lang === code) || voices.find((x) => x.lang?.startsWith(code.slice(0, 2)));
      // No voice for that language on this TV: say it in English so it is never silent.
      const u = new SpeechSynthesisUtterance(v || l === "en" ? text : `Token ${list} ready`);
      u.lang = v ? v.lang : "en-IN"; if (v) u.voice = v; u.rate = 0.9;
      const again = new SpeechSynthesisUtterance(u.text); again.lang = u.lang; if (v) again.voice = v; again.rate = 0.9;
      setTimeout(() => { speechSynthesis.speak(u); speechSynthesis.speak(again); }, 800); // said twice, one after the other
    } catch {}
  };
  const start = async () => {
    try { ctx.current = new AudioContext(); await ctx.current.resume(); } catch {}
    try { await document.documentElement.requestFullscreen?.(); } catch {}
    try { await navigator.wakeLock?.request("screen"); } catch {}
    setStarted(true);
  };

  return (
    <main className="board">
      <header><b>{d?.name || "…"}</b><span>Now serving · ఇప్పుడు ఇస్తున్నాం</span></header>
      <section className="board-ready">
        <h2>✅ READY · రెడీ</h2>
        <div className="board-tokens">
          {d?.ready?.length ? d.ready.map((t) => <span key={t} className={fresh.includes(t) ? "new" : ""}>{t}</span>) : <em>—</em>}
        </div>
      </section>
      <section className="board-making">
        <h2>⏳ Being made · తయారవుతోంది</h2>
        <div className="board-tokens small">{d?.making?.length ? d.making.map((t) => <span key={t}>{t}</span>) : <em>—</em>}</div>
      </section>
      {!started && (
        <div className="board-start-box">
          <div className="board-langs" role="group" aria-label="Voice language">
            {[["en", "English"], ["te", "తెలుగు"], ["hi", "हिन्दी"]].map(([k, label]) => (
              <button key={k} type="button" className={lang === k ? "on" : ""} onClick={() => pickLang(k)}>{label}</button>
            ))}
          </div>
          <button type="button" className="board-start" onClick={start}>▶ Tap to start the screen (with sound)</button>
        </div>
      )}
      <footer>by Paytoken</footer>
    </main>
  );
}
