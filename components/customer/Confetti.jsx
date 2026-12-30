"use client";
import { useEffect, useState } from "react";

// A short burst of confetti (no library). Shown once per moment; phones set to "reduce motion" skip it.
const COLORS = ["#f2c14e", "#ff4d5e", "#22c55e", "#60a5fa", "#ffe08a", "#f472b6"];
export default function Confetti({ fire }) {
  const [bits, setBits] = useState([]);
  useEffect(() => {
    if (!fire) return;
    if (typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;
    setBits(Array.from({ length: 46 }, (_, i) => ({
      i, left: Math.random() * 100, delay: Math.random() * 0.35, dur: 1.6 + Math.random() * 1.2,
      rot: Math.random() * 720 - 360, drift: Math.random() * 120 - 60, color: COLORS[i % COLORS.length], w: 6 + Math.random() * 6, round: Math.random() > 0.6,
    })));
    const t = setTimeout(() => setBits([]), 3200);
    return () => clearTimeout(t);
  }, [fire]);
  if (!bits.length) return null;
  return (
    <div className="confetti" aria-hidden="true">
      {bits.map((b) => (
        <span key={b.i} style={{ left: `${b.left}%`, width: b.w, height: b.round ? b.w : b.w * 1.8, background: b.color, borderRadius: b.round ? "50%" : 2,
          animationDelay: `${b.delay}s`, animationDuration: `${b.dur}s`, "--rot": `${b.rot}deg`, "--drift": `${b.drift}px` }} />
      ))}
    </div>
  );
}
