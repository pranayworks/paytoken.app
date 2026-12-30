"use client";
import { useEffect, useRef, useState } from "react";
import { openCamera, coverRect, beep, vibrate } from "@/components/games/media";

// CHAI POUR: the back camera shows your real table; a kettle hangs above a glass that slides along it.
// Drag to move the kettle (higher = more points but a wobblier stream), HOLD to pour, stop inside the fill line.
// High pours make froth (bonus). Tilting the phone sways the stream. The round is recorded as a short video to share.
const ROUND = 45;

export default function ChaiPour({ challenge, paused, onEnd, t }) {
  const canvas = useRef(null);
  const pausedRef = useRef(paused);
  pausedRef.current = paused;
  const endRef = useRef(onEnd);
  endRef.current = onEnd;
  const [phase, setPhase] = useState("loading");
  const [noCam, setNoCam] = useState(false);
  useEffect(() => { if (!noCam) return; const k = setTimeout(() => setNoCam(false), 5000); return () => clearTimeout(k); }, [noCam]);

  useEffect(() => {
    let alive = true, raf = 0, cam = null, rec = null, chunks = [];
    const cv = canvas.current;
    const ctx = cv.getContext("2d");
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    let W = 0, H = 0;
    const size = () => { W = cv.clientWidth; H = cv.clientHeight; cv.width = W * dpr; cv.height = H * dpr; ctx.setTransform(dpr, 0, 0, dpr, 0, 0); };
    size();
    window.addEventListener("resize", size);
    const ch = challenge || {};

    const st = { score: 0, glasses: 0, perfect: 0, elapsed: 0, over: false, pops: [], drops: [], splash: [], tilt: 0, shake: 0, best: 0 };
    const kettle = { x: 0, y: 0, pour: false };
    const newGlass = (first) => {
      const small = !!ch.small;
      return { x: first ? W / 2 : -60, dir: Math.random() < 0.5 ? 1 : -1, phase: Math.random() * 6, fill: 0, froth: 0, w: small ? 52 : 66, h: small ? 84 : 112,
        band: [0.74, 0.74 + 0.16 * (ch.band || 1)], pours: 0, heightSum: 0, heightN: 0, entering: !first, done: false, leave: 0, msg: "" };
    };
    let glass = null;

    const pos = (e) => { const b = cv.getBoundingClientRect(); return { x: e.clientX - b.left, y: e.clientY - b.top }; };
    const clampK = () => { kettle.x = Math.max(40, Math.min(W - 40, kettle.x)); kettle.y = Math.max(H * 0.1, Math.min(H * 0.6, kettle.y)); };
    const onDown = (e) => { const p = pos(e); kettle.x = p.x - 30; kettle.y = p.y - 70; clampK(); kettle.pour = true; if (glass) glass.pours += 1; };
    const onMove = (e) => { if (!kettle.pour && e.pointerType !== "mouse") return; const p = pos(e); kettle.x = p.x - 30; kettle.y = p.y - 70; clampK(); };
    const onUp = () => { if (kettle.pour) { kettle.pour = false; serveCheck(); } };
    cv.addEventListener("pointerdown", onDown);
    cv.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    const onTilt = (e) => { if (typeof e.gamma === "number") st.tilt = Math.max(-30, Math.min(30, e.gamma)) / 30; };
    window.addEventListener("deviceorientation", onTilt);

    const pop = (x, y, txt, c = "#fff", big = false) => st.pops.push({ x, y, txt, c, life: 1.2, big });

    const serveCheck = () => {
      if (!glass || glass.done || glass.entering) return;
      const f = glass.fill;
      if (f >= glass.band[0] && f <= glass.band[1]) {
        const avgH = glass.heightN ? glass.heightSum / glass.heightN : 0; // 0..1
        const heightPts = Math.round(avgH * 160 * (ch.height || 1));
        const frothPts = Math.round(Math.min(1, glass.froth) * 60 * (ch.froth || 1));
        const mid = (glass.band[0] + glass.band[1]) / 2, perfect = Math.abs(f - mid) < (glass.band[1] - glass.band[0]) * 0.22;
        const base = 100 + (perfect ? 80 * (ch.perfect || 1) : 0) + (ch.id === "double" && glass.pours === 2 ? 60 : 0);
        const pts = Math.round((base + heightPts + frothPts) * (ch.all || 1));
        st.score += pts; st.glasses += 1; if (perfect) st.perfect += 1;
        glass.done = true; glass.msg = perfect ? t.perfect : t.served;
        pop(glass.x, H * 0.55, `${perfect ? t.perfect + " " : ""}+${pts}`, perfect ? "#facc15" : "#fff", perfect);
        if (avgH > 0.55) pop(glass.x, H * 0.48, `${t.highPour} ${Math.round(avgH * 60)} cm!`, "#fb923c");
        beep(perfect ? 1046 : 784, 160, "triangle"); vibrate(perfect ? [30, 30, 60] : 30);
      }
    };

    const start = async () => {
      try { cam = await openCamera("environment"); } catch { cam = null; if (alive) setNoCam(true); }
      if (!alive) { cam?.stop(); return; }
      kettle.x = W / 2 - 30; kettle.y = H * 0.3;
      glass = newGlass(true);
      // record the round (canvas → video) so the customer can share their pour
      try {
        const stream = cv.captureStream?.(30);
        const type = ["video/mp4;codecs=avc1", "video/webm;codecs=vp9", "video/webm;codecs=vp8", "video/webm"].find((x) => window.MediaRecorder?.isTypeSupported?.(x));
        if (stream && type) { rec = new MediaRecorder(stream, { mimeType: type, videoBitsPerSecond: 1_200_000 }); rec.ondataavailable = (e) => e.data.size && chunks.push(e.data); rec.start(1000); }
      } catch { rec = null; }
      setPhase("play");
      loop(performance.now());
    };

    let last = 0;
    const loop = (now) => {
      if (!alive) return;
      raf = requestAnimationFrame(loop);
      const dt = Math.min(0.05, (now - (last || now)) / 1000); last = now;
      if (pausedRef.current || st.over) { draw(now, true); return; }
      st.elapsed += dt;
      const g = glass;
      const baseY = H * 0.86;
      // glass moves along the table
      if (g.entering) { g.x += 260 * dt; if (g.x >= W * 0.2) g.entering = false; }
      else if (g.done) { g.leave += dt; g.x += 420 * dt; if (g.x > W + 80) glass = newGlass(false); }
      else {
        const speed = (40 + st.glasses * 10) * (ch.move || 1);
        g.x += g.dir * speed * dt;
        if (g.x < W * 0.18) { g.x = W * 0.18; g.dir = 1; } if (g.x > W * 0.82) { g.x = W * 0.82; g.dir = -1; }
      }
      // pouring: stream from the spout, swaying with height, wind and phone tilt
      const spout = { x: kettle.x + 58, y: kettle.y + 34 };
      const top = baseY - g.h;
      const heightN = Math.max(0, Math.min(1, (top - spout.y) / (H * 0.6)));
      const sway = (Math.sin(now / 180) * 6 + Math.sin(now / 77) * 3) * (0.3 + heightN * 1.6) * (ch.sway || 1) + st.tilt * 26;
      st.streamX = spout.x + sway;
      if (kettle.pour && !g.done && !g.entering) {
        const surface = baseY - g.h * Math.min(1, g.fill);
        const inside = Math.abs(st.streamX - g.x) < g.w / 2 - 6;
        if (inside) {
          g.fill += dt * 0.34 * (ch.small ? 1.3 : 1);
          g.froth = Math.min(1.2, g.froth + dt * heightN * 0.9);
          g.heightSum += heightN; g.heightN += 1;
          if (Math.random() < 0.6) st.drops.push({ x: st.streamX + (Math.random() - 0.5) * 8, y: surface, vx: (Math.random() - 0.5) * 60, vy: -60 - Math.random() * 80, life: 0.4, c: "#e9c08a" });
          if (g.fill > 1) { // overflow!
            g.done = true; g.msg = t.overflow; st.shake = 0.4;
            pop(g.x, H * 0.55, t.overflow, "#ef4444", true); beep(160, 280, "sawtooth", 0.09); vibrate([80, 40, 80]);
            for (let i = 0; i < 30; i++) st.splash.push({ x: g.x + (Math.random() - 0.5) * g.w, y: top, vx: (Math.random() - 0.5) * 260, vy: -Math.random() * 200, life: 1, s: 3 + Math.random() * 5 });
          }
        } else {
          // spill on the table: small penalty
          st.score = Math.max(0, st.score - Math.round(40 * dt));
          if (Math.random() < 0.7) st.splash.push({ x: st.streamX, y: baseY + 6, vx: (Math.random() - 0.5) * 220, vy: -Math.random() * 160, life: 0.7, s: 2 + Math.random() * 4 });
        }
      }
      for (const p of st.drops) { p.vy += 500 * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.life -= dt; }
      st.drops = st.drops.filter((p) => p.life > 0);
      for (const p of st.splash) { p.vy += 600 * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.life -= dt; }
      st.splash = st.splash.filter((p) => p.life > 0);
      for (const p of st.pops) { p.y -= 40 * dt; p.life -= dt * 0.8; }
      st.pops = st.pops.filter((p) => p.life > 0);
      st.shake = Math.max(0, st.shake - dt);
      if (st.elapsed >= ROUND) return finish();
      draw(now, false);
    };

    const drawKettle = (x, y, tiltA) => {
      ctx.save(); ctx.translate(x + 30, y + 30); ctx.rotate(tiltA);
      const g = ctx.createLinearGradient(-30, -30, 30, 30); g.addColorStop(0, "#f1f5f9"); g.addColorStop(0.5, "#94a3b8"); g.addColorStop(1, "#475569");
      ctx.fillStyle = g; ctx.strokeStyle = "#334155"; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.ellipse(0, 6, 32, 26, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke(); // body
      ctx.beginPath(); ctx.moveTo(24, 0); ctx.quadraticCurveTo(46, -2, 30, 6); ctx.lineTo(28, 10); ctx.closePath(); ctx.fill(); ctx.stroke(); // spout
      ctx.beginPath(); ctx.ellipse(0, -18, 14, 5, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke(); // lid
      ctx.lineWidth = 5; ctx.strokeStyle = "#1e293b"; ctx.beginPath(); ctx.arc(-30, 6, 14, Math.PI * 0.6, Math.PI * 1.45); ctx.stroke(); // handle
      ctx.restore();
    };

    const draw = (now, frozen) => {
      ctx.save();
      if (st.shake > 0) ctx.translate((Math.random() - 0.5) * 14 * st.shake, 0);
      if (cam && cam.video.readyState >= 2) {
        const vr = coverRect(cam.video.videoWidth, cam.video.videoHeight, W, H);
        ctx.drawImage(cam.video, vr.x, vr.y, vr.w, vr.h);
        ctx.fillStyle = "rgba(0,0,0,.18)"; ctx.fillRect(0, 0, W, H);
      } else {
        const bg = ctx.createLinearGradient(0, 0, 0, H); bg.addColorStop(0, "#3b2412"); bg.addColorStop(0.7, "#1c120b"); bg.addColorStop(1, "#0c0b10");
        ctx.fillStyle = bg; ctx.fillRect(0, 0, W, H);
        ctx.fillStyle = "#5b3a1e"; ctx.fillRect(0, H * 0.86, W, H * 0.14); // the stall counter
        ctx.fillStyle = "rgba(255,255,255,.05)"; for (let i = 0; i < 6; i++) ctx.fillRect(0, H * 0.86 + i * 9, W, 2);
      }
      const baseY = H * 0.86;
      const g = glass;
      if (g) {
        const top = baseY - g.h;
        // table shadow
        ctx.fillStyle = "rgba(0,0,0,.35)"; ctx.beginPath(); ctx.ellipse(g.x, baseY + 4, g.w * 0.6, 8, 0, 0, Math.PI * 2); ctx.fill();
        // tea + froth
        const lvl = Math.min(1, g.fill);
        if (lvl > 0) {
          const ty = baseY - g.h * lvl;
          const tg = ctx.createLinearGradient(0, ty, 0, baseY); tg.addColorStop(0, "#d6a56b"); tg.addColorStop(1, "#8b5a2b");
          ctx.fillStyle = tg; ctx.beginPath(); ctx.moveTo(g.x - g.w / 2 + 5, ty); ctx.lineTo(g.x + g.w / 2 - 5, ty); ctx.lineTo(g.x + g.w / 2 - 9, baseY - 4); ctx.lineTo(g.x - g.w / 2 + 9, baseY - 4); ctx.fill();
          const fh = Math.min(18, g.froth * 18);
          if (fh > 1) { ctx.fillStyle = "rgba(255,246,230,.92)"; for (let i = 0; i < 7; i++) { ctx.beginPath(); ctx.arc(g.x - g.w / 2 + 10 + i * ((g.w - 20) / 6), ty - fh * 0.3 + Math.sin(now / 200 + i) * 1.5, fh * 0.45, 0, Math.PI * 2); ctx.fill(); } }
        }
        // fill line band
        if (!g.done) {
          const b0 = baseY - g.h * g.band[0], b1 = baseY - g.h * g.band[1];
          ctx.fillStyle = "rgba(34,197,94,.25)"; ctx.fillRect(g.x - g.w / 2 - 8, b1, g.w + 16, b0 - b1);
          ctx.strokeStyle = "#22c55e"; ctx.lineWidth = 2; ctx.setLineDash([5, 4]); ctx.strokeRect(g.x - g.w / 2 - 8, b1, g.w + 16, b0 - b1); ctx.setLineDash([]);
        }
        // glass (cutting-chai style)
        ctx.strokeStyle = "rgba(255,255,255,.85)"; ctx.lineWidth = 3;
        ctx.beginPath(); ctx.moveTo(g.x - g.w / 2, top); ctx.lineTo(g.x - g.w / 2 + 6, baseY); ctx.lineTo(g.x + g.w / 2 - 6, baseY); ctx.lineTo(g.x + g.w / 2, top); ctx.stroke();
        ctx.strokeStyle = "rgba(255,255,255,.25)"; for (let i = 1; i < 6; i++) { const yy = top + (g.h / 6) * i; ctx.beginPath(); ctx.moveTo(g.x - g.w / 2 + 3 + i * 0.6, yy); ctx.lineTo(g.x - g.w / 2 + 9, yy + 8); ctx.stroke(); }
        if (g.done && g.msg) { ctx.font = "900 18px system-ui"; ctx.textAlign = "center"; ctx.fillStyle = "#fff"; ctx.fillText(g.msg, g.x, top - 16); }
      }
      // stream
      const spout = { x: kettle.x + 58, y: kettle.y + 34 };
      if (kettle.pour && g && !g.done) {
        const endY = g && Math.abs(st.streamX - g.x) < g.w / 2 - 6 ? baseY - g.h * Math.min(1, g.fill) : baseY + 4;
        ctx.strokeStyle = "#c98d4f"; ctx.lineCap = "round";
        ctx.lineWidth = 7; ctx.beginPath(); ctx.moveTo(spout.x, spout.y);
        ctx.quadraticCurveTo(spout.x + (st.streamX - spout.x) * 0.2 + 6, (spout.y + endY) / 2, st.streamX, endY); ctx.stroke();
        ctx.strokeStyle = "rgba(255,230,190,.55)"; ctx.lineWidth = 2; ctx.stroke();
      }
      drawKettle(kettle.x, kettle.y, kettle.pour ? 0.55 : 0.1);
      for (const p of st.drops) { ctx.globalAlpha = Math.max(0, p.life / 0.4); ctx.fillStyle = p.c; ctx.beginPath(); ctx.arc(p.x, p.y, 3, 0, Math.PI * 2); ctx.fill(); }
      for (const p of st.splash) { ctx.globalAlpha = Math.max(0, p.life); ctx.fillStyle = "#b07a45"; ctx.beginPath(); ctx.arc(p.x, p.y, p.s, 0, Math.PI * 2); ctx.fill(); }
      ctx.globalAlpha = 1;
      ctx.textAlign = "center"; ctx.textBaseline = "middle";
      for (const p of st.pops) { ctx.globalAlpha = Math.max(0, p.life); ctx.fillStyle = p.c; ctx.font = `900 ${p.big ? 30 : 20}px system-ui`; ctx.lineWidth = 5; ctx.strokeStyle = "rgba(0,0,0,.5)"; ctx.strokeText(p.txt, p.x, p.y); ctx.fillText(p.txt, p.x, p.y); }
      ctx.globalAlpha = 1;
      // height meter next to the kettle
      if (g && kettle.pour) {
        const hcm = Math.round(Math.max(0, (baseY - g.h - spout.y) / (H * 0.6)) * 60);
        ctx.font = "800 14px system-ui"; ctx.fillStyle = "#fde68a"; ctx.textAlign = "left"; ctx.fillText(`↕ ${hcm} cm`, Math.min(W - 70, spout.x + 14), spout.y + 4);
      }
      ctx.restore();
      // HUD
      const left = Math.max(0, ROUND - st.elapsed);
      ctx.fillStyle = "rgba(0,0,0,.45)"; ctx.fillRect(0, 0, W, 6);
      ctx.fillStyle = left < 10 ? "#ef4444" : "#facc15"; ctx.fillRect(0, 0, W * (left / ROUND), 6);
      ctx.textAlign = "left"; ctx.textBaseline = "top"; ctx.font = "900 30px system-ui"; ctx.fillStyle = "#fff"; ctx.lineWidth = 5; ctx.strokeStyle = "rgba(0,0,0,.45)";
      ctx.strokeText(String(st.score), 16, 18); ctx.fillText(String(st.score), 16, 18);
      ctx.font = "700 16px system-ui"; ctx.fillText(`🥛 ${st.glasses}  ✨ ${st.perfect}`, 16, 56);
      if (st.elapsed < 4 && !frozen) { ctx.textAlign = "center"; ctx.font = "800 17px system-ui"; ctx.fillStyle = "#fff"; ctx.strokeText(t.pourHint, W / 2, H * 0.12); ctx.fillText(t.pourHint, W / 2, H * 0.12); }
      if (frozen && !st.over) { ctx.fillStyle = "rgba(0,0,0,.35)"; ctx.fillRect(0, 0, W, H); }
    };

    const finish = () => {
      if (st.over) return;
      st.over = true; kettle.pour = false;
      draw(performance.now(), false);
      beep(392, 300, "triangle", 0.08); vibrate([60, 60, 60]);
      const done = (blob) => endRef.current?.({ score: st.score, glasses: st.glasses, perfect: st.perfect, blob });
      if (rec && rec.state !== "inactive") { rec.onstop = () => done(chunks.length ? new Blob(chunks, { type: rec.mimeType || "video/webm" }) : null); try { rec.stop(); } catch { done(null); } }
      else cv.toBlob((b) => done(b), "image/jpeg", 0.88);
    };

    start();
    return () => {
      alive = false; cancelAnimationFrame(raf);
      window.removeEventListener("resize", size); window.removeEventListener("pointerup", onUp); window.removeEventListener("deviceorientation", onTilt);
      cv.removeEventListener("pointerdown", onDown); cv.removeEventListener("pointermove", onMove);
      try { if (rec && rec.state !== "inactive") rec.stop(); } catch {}
      try { cam?.stop(); } catch {}
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className="game-stage">
      <canvas ref={canvas} className="game-canvas" style={{ touchAction: "none" }} />
      {phase === "loading" && <div className="game-center"><div className="game-spin" />{t.loadingCam}</div>}
      {noCam && <div className="game-toastline">{t.noCamPour}</div>}
    </div>
  );
}
