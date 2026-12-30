"use client";
import { useEffect, useRef } from "react";
import { beep, vibrate } from "@/components/games/media";

// CHAI TOWER: a glass of chai swings above the stack. TAP to drop it. Whatever hangs over the edge is cut off
// and falls; the tower gets narrower. PERFECT drops keep it wide (3 in a row → it grows back). No camera.
const SKY = [ // blue morning → golden afternoon → sunset → night, as the tower climbs (neighbours share colours: smooth fades)
  ["#5fb4ff", "#cfeeff"], ["#6aa8ff", "#ffe3b0"], ["#ff9f6b", "#ffd9a0"], ["#c2508a", "#ff9f6b"], ["#3b2a6b", "#c2508a"], ["#0b1030", "#3b2a6b"],
];
const mix = (a, b, t) => {
  const p = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
  const x = p(a), y = p(b);
  return `rgb(${x.map((v, i) => Math.round(v + (y[i] - v) * t)).join(",")})`;
};

export default function ChaiTower({ challenge, paused, onEnd, t }) {
  const canvas = useRef(null);
  const pausedRef = useRef(paused);
  pausedRef.current = paused;
  const endRef = useRef(onEnd);
  endRef.current = onEnd;

  useEffect(() => {
    let alive = true, raf = 0;
    const cv = canvas.current;
    const ctx = cv.getContext("2d");
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    let W = 0, H = 0;
    const size = () => { W = cv.clientWidth; H = cv.clientHeight; cv.width = W * dpr; cv.height = H * dpr; ctx.setTransform(dpr, 0, 0, dpr, 0, 0); };
    size();
    window.addEventListener("resize", size);
    const ch = challenge || {};

    const LH = 34; // layer height
    const startW = Math.min(W * 0.62, 260) * (ch.wide || 1) * (ch.tiny ? 0.72 : 1);
    const st = {
      layers: [{ x: W / 2 - startW / 2, w: startW, y: 0, hue: 0, golden: false }], // y = layer index
      cur: null, falling: [], parts: [], pops: [], steam: [],
      score: 0, perfect: 0, streak: 0, cam: 0, over: false, shake: 0, flash: 0, best: 0, dropping: null,
    };
    const speedFor = (n) => (150 + n * 9 * (ch.ramp || 1)) * (ch.speed || 1);
    const spawn = () => {
      const top = st.layers[st.layers.length - 1];
      const n = st.layers.length;
      const fromLeft = n % 2 === 1;
      st.cur = { x: fromLeft ? -top.w : W, w: top.w, y: n, dir: fromLeft ? 1 : -1, golden: ch.golden && n % 10 === 0 };
    };
    spawn();

    const pop = (x, y, txt, c = "#fff", big = false) => st.pops.push({ x, y, txt, c, life: 1.1, big });
    const screenY = (layerIdx) => H * 0.78 - (layerIdx - st.cam) * LH; // top of a layer on screen

    const drop = () => {
      if (st.over || pausedRef.current || !st.cur) return;
      const c = st.cur, top = st.layers[st.layers.length - 1];
      const left = Math.max(c.x, top.x), right = Math.min(c.x + c.w, top.x + top.w);
      const overlap = right - left;
      if (overlap <= 0) { // missed the tower completely: it falls, game over
        st.falling.push({ x: c.x, w: c.w, y: screenY(c.y), vy: 0, vx: c.dir * 60, rot: 0, vr: c.dir * 1.5 });
        st.cur = null; st.shake = 0.6; beep(140, 320, "sawtooth", 0.1); vibrate([80, 40, 160]);
        return finish();
      }
      const n = st.layers.length;
      const perfect = Math.abs(c.x - top.x) <= Math.max(5, top.w * 0.03);
      let nx = left, nw = overlap;
      if (perfect) {
        nx = top.x; nw = top.w; st.streak += 1; st.perfect += 1;
        if (st.streak >= 3) { const grow = Math.min(18, startW - nw); if (grow > 0) { nw += grow; nx -= grow / 2; } }
        const bonus = Math.round(10 * st.streak * (ch.perfect || 1));
        st.score += bonus; st.flash = 1;
        pop(W / 2, screenY(n) - 30, `${t.perfect} +${bonus}`, "#facc15", true);
        beep(620 + Math.min(st.streak, 10) * 70, 120, "triangle"); vibrate(25);
        for (let i = 0; i < 18; i++) st.parts.push({ x: nx + Math.random() * nw, y: screenY(n), vx: (Math.random() - 0.5) * 160, vy: -Math.random() * 200, life: 0.8, c: "#fde68a" });
      } else {
        st.streak = 0;
        // the part hanging over the edge is cut and falls
        const cutX = c.x < top.x ? c.x : right, cutW = c.w - overlap;
        if (cutW > 0.5) st.falling.push({ x: cutX, w: cutW, y: screenY(c.y), vy: 0, vx: (c.x < top.x ? -1 : 1) * 70, rot: 0, vr: (c.x < top.x ? -1 : 1) * 2.4 });
        beep(400, 70, "square", 0.05);
      }
      const pts = Math.round((1 + (c.golden ? 20 : 0)) * 10 * (ch.all || 1));
      st.score += pts;
      if (c.golden) pop(W / 2, screenY(n) - 56, `⭐ +${pts}`, "#facc15", true);
      st.layers.push({ x: nx, w: nw, y: n, golden: !!c.golden });
      st.best = n;
      st.cur = null;
      if (Math.random() < 0.8) st.steam.push({ x: nx + nw / 2, y: screenY(n), life: 1.6, s: 10 + Math.random() * 8 });
      spawn();
    };
    const onTap = (e) => { e.preventDefault(); drop(); };
    cv.addEventListener("pointerdown", onTap);
    const onKey = (e) => { if (e.code === "Space" || e.key === "Enter") { e.preventDefault(); drop(); } };
    window.addEventListener("keydown", onKey);

    let last = 0;
    const loop = (now) => {
      if (!alive) return;
      raf = requestAnimationFrame(loop);
      const dt = Math.min(0.05, (now - (last || now)) / 1000); last = now;
      if (!pausedRef.current && !st.over) {
        if (st.cur) {
          const sp = speedFor(st.layers.length);
          st.cur.x += st.cur.dir * sp * dt;
          if (st.cur.x + st.cur.w > W + 10) { st.cur.x = W + 10 - st.cur.w; st.cur.dir = -1; }
          if (st.cur.x < -10) { st.cur.x = -10; st.cur.dir = 1; }
        }
        // camera follows the top of the tower
        const want = Math.max(0, st.layers.length - 9);
        st.cam += (want - st.cam) * Math.min(1, dt * 4);
      }
      for (const f of st.falling) { f.vy += 1400 * dt; f.y += f.vy * dt; f.x += f.vx * dt; f.rot += f.vr * dt; }
      st.falling = st.falling.filter((f) => f.y < H + 200);
      for (const p of st.parts) { p.vy += 500 * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.life -= dt; }
      st.parts = st.parts.filter((p) => p.life > 0);
      for (const p of st.pops) { p.y -= 40 * dt; p.life -= dt * 0.9; }
      st.pops = st.pops.filter((p) => p.life > 0);
      for (const s of st.steam) { s.y -= 30 * dt; s.life -= dt; }
      st.steam = st.steam.filter((s) => s.life > 0);
      st.shake = Math.max(0, st.shake - dt); st.flash = Math.max(0, st.flash - dt * 2.5);
      draw(now);
    };

    const glass = (x, y, w, golden, alpha = 1) => {
      ctx.save(); ctx.globalAlpha = alpha;
      const r = 8;
      const g = ctx.createLinearGradient(0, y, 0, y + LH);
      if (golden) { g.addColorStop(0, "#fff1a8"); g.addColorStop(1, "#e0a400"); }
      else { g.addColorStop(0, "#e2b27a"); g.addColorStop(0.55, "#b77a3e"); g.addColorStop(1, "#7a4a22"); }
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.roundRect ? ctx.roundRect(x, y, w, LH - 3, r) : ctx.rect(x, y, w, LH - 3); ctx.fill();
      ctx.fillStyle = golden ? "rgba(255,255,255,.7)" : "rgba(255,246,230,.92)"; // froth on top
      ctx.beginPath(); ctx.roundRect ? ctx.roundRect(x + 2, y, w - 4, 7, 4) : ctx.rect(x + 2, y, w - 4, 7); ctx.fill();
      ctx.strokeStyle = "rgba(255,255,255,.55)"; ctx.lineWidth = 2; // glass shine
      ctx.beginPath(); ctx.moveTo(x + 8, y + 10); ctx.lineTo(x + 8, y + LH - 8); ctx.stroke();
      ctx.strokeStyle = "rgba(0,0,0,.18)"; ctx.lineWidth = 1; ctx.strokeRect(x + 0.5, y + 0.5, w - 1, LH - 4);
      ctx.restore();
    };

    const draw = (now) => {
      // sky by height
      const h = Math.min(SKY.length - 1.001, st.layers.length / 12);
      const i = Math.floor(h), f = h - i;
      const top = mix(SKY[i][0], SKY[i + 1][0], f), bot = mix(SKY[i][1], SKY[i + 1][1], f);
      const g = ctx.createLinearGradient(0, 0, 0, H); g.addColorStop(0, top); g.addColorStop(1, bot);
      ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
      if (h > 3.3) { ctx.fillStyle = "rgba(255,255,255,.8)"; for (let k = 0; k < 40; k++) { const sx = (k * 97) % W, sy = (k * 53) % (H * 0.6); ctx.fillRect(sx, sy, 1.5, 1.5); } }
      ctx.save();
      if (st.shake > 0) ctx.translate((Math.random() - 0.5) * 18 * st.shake, 0);
      // city skyline, sliding down as we climb
      const groundY = screenY(0) + LH;
      ctx.fillStyle = "rgba(30,20,40,.35)";
      for (let k = 0; k < 12; k++) { const bw = W / 10, bh = 40 + ((k * 37) % 90); ctx.fillRect(k * bw - 10, groundY - bh, bw - 6, bh + 400); }
      ctx.fillStyle = "#3b2412"; ctx.fillRect(0, groundY, W, H); // the counter
      // tower
      for (const L of st.layers) { const y = screenY(L.y); if (y > -LH && y < H + LH) glass(L.x, y, L.w, L.golden); }
      if (st.cur) glass(st.cur.x, screenY(st.cur.y), st.cur.w, st.cur.golden);
      for (const fl of st.falling) { ctx.save(); ctx.translate(fl.x + fl.w / 2, fl.y + LH / 2); ctx.rotate(fl.rot); glass(-fl.w / 2, -LH / 2, fl.w, false, 0.95); ctx.restore(); }
      for (const s of st.steam) { ctx.globalAlpha = Math.max(0, s.life / 1.6) * 0.5; ctx.fillStyle = "#fff"; ctx.beginPath(); ctx.arc(s.x + Math.sin(now / 300 + s.s) * 6, s.y, s.s * (1.6 - s.life / 1.6 + 0.4), 0, Math.PI * 2); ctx.fill(); }
      ctx.globalAlpha = 1;
      for (const p of st.parts) { ctx.globalAlpha = Math.max(0, p.life / 0.8); ctx.fillStyle = p.c; ctx.beginPath(); ctx.arc(p.x, p.y, 3, 0, Math.PI * 2); ctx.fill(); }
      ctx.globalAlpha = 1;
      ctx.textAlign = "center"; ctx.textBaseline = "middle";
      for (const p of st.pops) { ctx.globalAlpha = Math.max(0, p.life); ctx.fillStyle = p.c; ctx.font = `900 ${p.big ? 28 : 20}px system-ui`; ctx.lineWidth = 5; ctx.strokeStyle = "rgba(0,0,0,.45)"; ctx.strokeText(p.txt, p.x, p.y); ctx.fillText(p.txt, p.x, p.y); }
      ctx.globalAlpha = 1;
      ctx.restore();
      if (st.flash > 0) { ctx.fillStyle = `rgba(255,236,170,${0.25 * st.flash})`; ctx.fillRect(0, 0, W, H); }
      // HUD: height + score
      ctx.textAlign = "center"; ctx.textBaseline = "top"; ctx.lineWidth = 6; ctx.strokeStyle = "rgba(0,0,0,.35)";
      ctx.font = "900 64px system-ui"; ctx.fillStyle = "#fff";
      ctx.strokeText(String(st.layers.length - 1), W / 2, 26); ctx.fillText(String(st.layers.length - 1), W / 2, 26);
      ctx.font = "800 16px system-ui"; ctx.strokeText(`${t.score} ${st.score}${st.streak >= 2 ? `  ·  ✨×${st.streak}` : ""}`, W / 2, 96); ctx.fillText(`${t.score} ${st.score}${st.streak >= 2 ? `  ·  ✨×${st.streak}` : ""}`, W / 2, 96);
      if (st.layers.length < 3 && !st.over) { ctx.font = "800 17px system-ui"; ctx.strokeText(t.towerHint, W / 2, H * 0.3); ctx.fillText(t.towerHint, W / 2, H * 0.3); }
      if (pausedRef.current && !st.over) { ctx.fillStyle = "rgba(0,0,0,.35)"; ctx.fillRect(0, 0, W, H); }
    };

    const finish = () => {
      if (st.over) return;
      st.over = true;
      setTimeout(() => {
        if (!alive) return;
        draw(performance.now());
        const snap = document.createElement("canvas");
        const sw = 720, sh = Math.round(720 * (H / W)) || 1280;
        snap.width = sw; snap.height = sh;
        const sx = snap.getContext("2d");
        sx.drawImage(cv, 0, 0, sw, sh);
        const gr = sx.createLinearGradient(0, sh * 0.62, 0, sh); gr.addColorStop(0, "rgba(12,11,16,0)"); gr.addColorStop(1, "rgba(12,11,16,.92)");
        sx.fillStyle = gr; sx.fillRect(0, sh * 0.6, sw, sh * 0.4);
        sx.textAlign = "center"; sx.fillStyle = "#facc15"; sx.font = "900 110px system-ui"; sx.fillText(String(st.score), sw / 2, sh - 210);
        sx.fillStyle = "#fff"; sx.font = "800 42px system-ui"; sx.fillText(`🍵 CHAI TOWER · ${st.layers.length - 1} 🥛`, sw / 2, sh - 140);
        sx.font = "600 30px system-ui"; sx.fillStyle = "rgba(255,255,255,.8)"; sx.fillText(t.shareLine, sw / 2, sh - 80);
        snap.toBlob((blob) => endRef.current?.({ score: st.score, height: st.layers.length - 1, blob }), "image/jpeg", 0.88);
      }, 900); // let the last glass fall first
    };

    raf = requestAnimationFrame(loop);
    return () => {
      alive = false; cancelAnimationFrame(raf);
      window.removeEventListener("resize", size); window.removeEventListener("keydown", onKey);
      cv.removeEventListener("pointerdown", onTap);
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className="game-stage">
      <canvas ref={canvas} className="game-canvas" style={{ touchAction: "none" }} aria-label={t.tower} />
    </div>
  );
}
