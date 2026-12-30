"use client";
import { useEffect, useRef, useState } from "react";
import { openCamera, coverRect, loadFaceMesh, beep, vibrate } from "@/components/games/media";

// SAMOSA GULP: the front camera shows your face; food flies at you; OPEN YOUR MOUTH to eat it.
// Close it for 🌶️ chillies. Face tracking runs on the phone (MediaPipe Face Mesh); no picture leaves the phone.
// Without a camera (or if the customer says no) it falls back to TAP mode: drag the face, hold to open the mouth.
const FOOD = {
  samosa: { e: "🥟", pts: 10, w: 40 },
  biscuit: { e: "🍪", pts: 8, w: 25 },
  tea: { e: "☕", pts: 12, w: 20 },
  puff: { e: "🥐", pts: 9, w: 12 },
  golden: { e: "⭐", pts: 50, w: 4 },
  chilli: { e: "🌶️", pts: 0, w: 15 },
};
const ROUND = 60; // seconds
const LIVES = 3;

export default function SamosaGulp({ challenge, paused, onEnd, t }) {
  const canvas = useRef(null);
  const pausedRef = useRef(paused);
  pausedRef.current = paused;
  const [phase, setPhase] = useState("loading"); // loading | play
  const [hint, setHint] = useState("");
  const [tapNote, setTapNote] = useState(false);
  useEffect(() => { if (!tapNote) return; const k = setTimeout(() => setTapNote(false), 5000); return () => clearTimeout(k); }, [tapNote]);
  const endRef = useRef(onEnd);
  endRef.current = onEnd;

  useEffect(() => {
    let alive = true, raf = 0, cam = null, fm = null, busy = false;
    const cv = canvas.current;
    const ctx = cv.getContext("2d");
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    let W = 0, H = 0;
    const size = () => { W = cv.clientWidth; H = cv.clientHeight; cv.width = W * dpr; cv.height = H * dpr; ctx.setTransform(dpr, 0, 0, dpr, 0, 0); };
    size();
    window.addEventListener("resize", size);

    const ch = challenge || {};
    const weights = Object.fromEntries(Object.entries(FOOD).map(([k, f]) => [k, f.w * (k === "chilli" ? ch.chilli || 1 : k === "golden" ? ch.golden || 1 : k === "biscuit" ? ch.biscuit || 1 : 1)]));
    const totalW = Object.values(weights).reduce((a, b) => a + b, 0);
    const pick = () => { let r = Math.random() * totalW; for (const [k, w] of Object.entries(weights)) { if ((r -= w) <= 0) return k; } return "samosa"; };

    // Mouth: where it is (screen px), how big, and open or not. Camera mode fills it from the face tracker.
    const mouth = { x: 0, y: 0, r: 46, open: false, openAmt: 0, seen: 0, faceW: 160, tap: false };
    const st = { score: 0, lives: LIVES, combo: 0, best: 0, t0: 0, elapsed: 0, items: [], parts: [], pops: [], spawnAt: 0, red: 0, shake: 0, mega: 0, over: false };
    let mode = "camera";

    // ---- tap mode (no camera) ----
    const onDown = (e) => { if (mode !== "tap") return; mouth.open = true; mouth.x = e.clientX - cv.getBoundingClientRect().left; mouth.y = e.clientY - cv.getBoundingClientRect().top - 40; };
    const onMove = (e) => { if (mode !== "tap") return; mouth.x = e.clientX - cv.getBoundingClientRect().left; mouth.y = e.clientY - cv.getBoundingClientRect().top - 40; };
    const onUp = () => { if (mode === "tap") mouth.open = false; };
    cv.addEventListener("pointerdown", onDown);
    cv.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);

    const lm = (pts, i, vr) => ({ x: vr.x + (1 - pts[i].x) * vr.w, y: vr.y + pts[i].y * vr.h }); // mirrored like a selfie
    const onResults = (res) => {
      const face = res.multiFaceLandmarks?.[0];
      if (!face || !cam) { if (performance.now() - mouth.seen > 1500) setHint("face"); return; }
      const vr = coverRect(cam.video.videoWidth || 640, cam.video.videoHeight || 480, W, H);
      const up = lm(face, 13, vr), lo = lm(face, 14, vr), l = lm(face, 61, vr), r = lm(face, 291, vr);
      const width = Math.hypot(r.x - l.x, r.y - l.y) || 1;
      const gap = Math.hypot(lo.x - up.x, lo.y - up.y);
      const ratio = gap / width;
      mouth.openAmt = mouth.openAmt * 0.5 + ratio * 0.5;
      mouth.open = mouth.openAmt > 0.28;
      mouth.x = (up.x + lo.x) / 2; mouth.y = (up.y + lo.y) / 2;
      mouth.r = Math.max(30, width * 0.75);
      const fl = lm(face, 234, vr), fr = lm(face, 454, vr);
      mouth.faceW = Math.hypot(fr.x - fl.x, fr.y - fl.y);
      mouth.seen = performance.now();
      setHint("");
    };

    const start = async () => {
      try {
        cam = await openCamera("user");
        if (!alive) return cam.stop();
        try {
          fm = await loadFaceMesh();
          fm.onResults(onResults);
          await fm.initialize?.();
        } catch { fm = null; }
        if (!fm) { mode = "tap"; try { cam.stop(); } catch {} cam = null; setTapNote(true); }
      } catch { cam = null; mode = "tap"; if (alive) setTapNote(true); }
      if (!alive) return;
      if (mode === "tap") { mouth.tap = true; mouth.x = W / 2; mouth.y = H * 0.7; }
      setPhase("play");
      st.t0 = performance.now(); st.spawnAt = st.t0 + 600;
      loop(st.t0);
    };

    const spawn = (now) => {
      const k = pick();
      const fromSide = Math.random() < 0.35;
      const speed = (1 + st.elapsed / 40) * (ch.speed || 1);
      const tx = W * (0.25 + Math.random() * 0.5), ty = H * (0.35 + Math.random() * 0.35);
      const sx = fromSide ? (Math.random() < 0.5 ? -40 : W + 40) : W * Math.random();
      const sy = fromSide ? H * (0.1 + Math.random() * 0.4) : -50;
      const dur = (2.2 - Math.min(1.1, st.elapsed / 50)) / (ch.speed || 1);
      st.items.push({ k, x: sx, y: sy, vx: (tx - sx) / dur, vy: (ty - sy) / dur - 60, g: 90 * speed, rot: Math.random() * 6, vr: (Math.random() - 0.5) * 6, r: k === "golden" ? 26 : 30, born: now, life: dur + 1.6 });
      st.spawnAt = now + Math.max(320, 950 - st.elapsed * 12) / (ch.speed || 1);
    };

    const burst = (x, y, color, n = 14) => { for (let i = 0; i < n; i++) { const a = Math.random() * Math.PI * 2, v = 80 + Math.random() * 220; st.parts.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 60, life: 0.7, c: color, s: 3 + Math.random() * 5 }); } };
    const popText = (x, y, txt, c = "#fff", big = false) => st.pops.push({ x, y, txt, c, life: 1, big });

    let last = 0, faceT = 0;
    const loop = (now) => {
      if (!alive) return;
      raf = requestAnimationFrame(loop);
      const dt = Math.min(0.05, (now - (last || now)) / 1000); last = now;
      // face tracking ~20 fps, one frame at a time
      if (fm && cam && !busy && now - faceT > 45) { busy = true; faceT = now; fm.send({ image: cam.video }).catch(() => {}).finally(() => { busy = false; }); }
      if (pausedRef.current || st.over) { draw(now, true); return; }
      st.elapsed += dt;
      if (now >= st.spawnAt) spawn(now);
      // move + catch
      for (const it of st.items) {
        it.vy += it.g * dt; it.x += it.vx * dt; it.y += it.vy * dt; it.rot += it.vr * dt;
        const d = Math.hypot(it.x - mouth.x, it.y - mouth.y);
        if (!it.done && mouth.open && d < mouth.r * 0.8 + it.r * 0.6 && (mode === "tap" || now - mouth.seen < 400)) {
          it.done = true;
          if (it.k === "chilli") {
            st.lives -= 1; st.combo = 0; st.red = 1; st.shake = 0.5;
            burst(it.x, it.y, "#ef4444", 24); popText(mouth.x, mouth.y - 40, t.hot, "#ff6b6b", true);
            vibrate([80, 40, 120]); beep(140, 260, "sawtooth", 0.1);
            if (st.lives <= 0) return finish();
          } else {
            const f = FOOD[it.k];
            st.combo += 1; st.best = Math.max(st.best, st.combo);
            const mult = (ch.mult?.[it.k] || 1) * (ch.all || 1) * (1 + Math.min(st.combo, 20) * 0.05);
            const pts = Math.round(f.pts * mult);
            st.score += pts;
            burst(it.x, it.y, it.k === "golden" ? "#facc15" : "#f5c37a", it.k === "golden" ? 26 : 12);
            popText(it.x, it.y - 20, `+${pts}`, it.k === "golden" ? "#facc15" : "#fff");
            beep(it.k === "golden" ? 980 : 520 + Math.min(st.combo, 12) * 40, 80, "triangle");
            vibrate(15);
            if (st.combo % 5 === 0) {
              const bonus = Math.round(25 * (ch.combo || 1) * (st.combo / 5));
              st.score += bonus; st.mega = 1;
              popText(W / 2, H * 0.3, `${t.mega} +${bonus}`, "#facc15", true);
              beep(1200, 160, "square", 0.06);
            }
          }
        }
      }
      // missed food (off screen) breaks the combo
      st.items = st.items.filter((it) => {
        const gone = it.done || it.y > H + 60 || it.x < -80 || it.x > W + 80 || (now - it.born) / 1000 > it.life + 2;
        if (gone && !it.done && it.k !== "chilli" && it.y > H + 60) st.combo = 0;
        return !gone;
      });
      for (const p of st.parts) { p.vy += 400 * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.life -= dt; }
      st.parts = st.parts.filter((p) => p.life > 0);
      for (const p of st.pops) { p.y -= 50 * dt; p.life -= dt * 0.9; }
      st.pops = st.pops.filter((p) => p.life > 0);
      st.red = Math.max(0, st.red - dt * 1.2); st.shake = Math.max(0, st.shake - dt); st.mega = Math.max(0, st.mega - dt * 1.5);
      if (st.elapsed >= ROUND) return finish();
      draw(now, false);
    };

    const draw = (now, frozen) => {
      ctx.save();
      if (st.shake > 0) ctx.translate((Math.random() - 0.5) * 16 * st.shake, (Math.random() - 0.5) * 16 * st.shake);
      // background: your face (mirrored) or a warm stall background in tap mode
      if (cam && cam.video.readyState >= 2) {
        const vr = coverRect(cam.video.videoWidth, cam.video.videoHeight, W, H);
        ctx.save(); ctx.translate(W, 0); ctx.scale(-1, 1);
        ctx.drawImage(cam.video, W - vr.x - vr.w, vr.y, vr.w, vr.h);
        ctx.restore();
      } else {
        const g = ctx.createLinearGradient(0, 0, 0, H); g.addColorStop(0, "#2a1a0e"); g.addColorStop(1, "#0c0b10");
        ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
      }
      // chilli: face goes red + steam from the ears
      if (st.red > 0) {
        ctx.fillStyle = `rgba(239,68,68,${0.35 * st.red})`; ctx.fillRect(0, 0, W, H);
        ctx.font = "34px system-ui"; ctx.textAlign = "center";
        const off = mouth.faceW * 0.62 || 90;
        for (const s of [-1, 1]) ctx.fillText("💨", mouth.x + s * off, mouth.y - mouth.faceW * 0.35 - (1 - st.red) * 40);
      }
      // tap-mode face
      if (mode === "tap") {
        ctx.font = "84px system-ui"; ctx.textAlign = "center"; ctx.textBaseline = "middle";
        ctx.fillText(mouth.open ? "😮" : "🙂", mouth.x, mouth.y);
      }
      // mouth ring
      if (mouth.open && (mode === "tap" || now - mouth.seen < 400)) {
        ctx.strokeStyle = "rgba(250,204,21,.9)"; ctx.lineWidth = 3; ctx.setLineDash([6, 6]);
        ctx.beginPath(); ctx.arc(mouth.x, mouth.y, mouth.r * 0.8, 0, Math.PI * 2); ctx.stroke(); ctx.setLineDash([]);
      }
      // food
      ctx.textAlign = "center"; ctx.textBaseline = "middle";
      for (const it of st.items) {
        ctx.save(); ctx.translate(it.x, it.y); ctx.rotate(it.rot);
        if (it.k === "golden") { ctx.shadowColor = "#facc15"; ctx.shadowBlur = 24; }
        if (it.k === "chilli") { ctx.shadowColor = "#ef4444"; ctx.shadowBlur = 14; }
        ctx.font = `${it.r * 2}px system-ui`; ctx.fillText(FOOD[it.k].e, 0, 0);
        ctx.restore();
      }
      for (const p of st.parts) { ctx.globalAlpha = Math.max(0, p.life / 0.7); ctx.fillStyle = p.c; ctx.beginPath(); ctx.arc(p.x, p.y, p.s, 0, Math.PI * 2); ctx.fill(); }
      ctx.globalAlpha = 1;
      for (const p of st.pops) {
        ctx.globalAlpha = Math.max(0, p.life); ctx.fillStyle = p.c;
        ctx.font = `900 ${p.big ? 34 : 22}px system-ui`; ctx.lineWidth = 5; ctx.strokeStyle = "rgba(0,0,0,.5)";
        ctx.strokeText(p.txt, p.x, p.y); ctx.fillText(p.txt, p.x, p.y);
      }
      ctx.globalAlpha = 1;
      ctx.restore();
      // HUD
      const left = Math.max(0, ROUND - st.elapsed);
      ctx.fillStyle = "rgba(0,0,0,.45)"; ctx.fillRect(0, 0, W, 6);
      ctx.fillStyle = left < 10 ? "#ef4444" : "#facc15"; ctx.fillRect(0, 0, W * (left / ROUND), 6);
      ctx.textAlign = "left"; ctx.textBaseline = "top"; ctx.font = "900 30px system-ui"; ctx.fillStyle = "#fff";
      ctx.lineWidth = 5; ctx.strokeStyle = "rgba(0,0,0,.45)";
      ctx.strokeText(String(st.score), 16, 18); ctx.fillText(String(st.score), 16, 18);
      ctx.font = "22px system-ui"; ctx.fillText("❤️".repeat(Math.max(0, st.lives)) + "🤍".repeat(LIVES - Math.max(0, st.lives)), 16, 56);
      if (st.combo >= 2) {
        ctx.textAlign = "right"; ctx.font = `900 ${22 + st.mega * 10}px system-ui`; ctx.fillStyle = "#facc15";
        ctx.strokeText(`×${st.combo}`, W - 16, 20); ctx.fillText(`×${st.combo}`, W - 16, 20);
      }
      if (frozen && !st.over) { ctx.fillStyle = "rgba(0,0,0,.35)"; ctx.fillRect(0, 0, W, H); }
    };

    const finish = () => {
      if (st.over) return;
      st.over = true;
      draw(performance.now(), false);
      // the share photo: this exact moment + a banner with the score
      const snap = document.createElement("canvas");
      const sw = 720, sh = Math.round(720 * (H / W)) || 1280;
      snap.width = sw; snap.height = sh;
      const sx = snap.getContext("2d");
      sx.drawImage(cv, 0, 0, sw, sh);
      const g = sx.createLinearGradient(0, sh * 0.62, 0, sh); g.addColorStop(0, "rgba(12,11,16,0)"); g.addColorStop(1, "rgba(12,11,16,.92)");
      sx.fillStyle = g; sx.fillRect(0, sh * 0.6, sw, sh * 0.4);
      sx.textAlign = "center"; sx.fillStyle = "#facc15"; sx.font = "900 120px system-ui"; sx.fillText(String(st.score), sw / 2, sh - 210);
      sx.fillStyle = "#fff"; sx.font = "800 44px system-ui"; sx.fillText(st.best >= 2 ? `🥟 SAMOSA GULP · ×${st.best} combo` : "🥟 SAMOSA GULP", sw / 2, sh - 140);
      sx.font = "600 30px system-ui"; sx.fillStyle = "rgba(255,255,255,.8)"; sx.fillText(t.shareLine, sw / 2, sh - 80);
      beep(330, 300, "triangle", 0.08); vibrate([60, 60, 60]);
      snap.toBlob((blob) => endRef.current?.({ score: st.score, combo: st.best, blob }), "image/jpeg", 0.88);
    };

    start();
    return () => {
      alive = false; cancelAnimationFrame(raf);
      window.removeEventListener("resize", size); window.removeEventListener("pointerup", onUp);
      cv.removeEventListener("pointerdown", onDown); cv.removeEventListener("pointermove", onMove);
      try { cam?.stop(); } catch {}
      try { fm?.onResults(() => {}); } catch {}
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className="game-stage">
      <canvas ref={canvas} className="game-canvas" style={{ touchAction: "none" }} />
      {phase === "loading" && <div className="game-center"><div className="game-spin" />{t.loadingCam}</div>}
      {tapNote && <div className="game-toastline">{t.tapMode}</div>}
      {phase === "play" && hint === "face" && <div className="game-toastline">{t.showFace}</div>}
    </div>
  );
}
