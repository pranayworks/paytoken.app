"use client";
import { useCallback, useEffect, useMemo, useState } from "react";
import dynamic from "next/dynamic";
import { shareFile, vibrate, beep } from "@/components/games/media";

// The games only download when a customer taps Play (the token page stays fast).
const SamosaGulp = dynamic(() => import("@/components/games/SamosaGulp"), { ssr: false });
const ChaiPour = dynamic(() => import("@/components/games/ChaiPour"), { ssr: false });
const LIST = [
  { id: "gulp", emoji: "🥟", cam: "🤳" },
  { id: "pour", emoji: "🫖", cam: "📷" },
];
const dayKey = () => new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });

// Full-screen game layer on the token page: pick a game → play → score, top scorers, share.
// The token stays on top, and the game pauses by itself the moment the order is ready.
export default function GameShell({ orderId, code, token, ready, t, onClose }) {
  const g = t.games;
  const [game, setGame] = useState(null); // null = choose
  const [screen, setScreen] = useState("menu"); // menu | play | over
  const [board, setBoard] = useState({});
  const [result, setResult] = useState(null);
  const [round, setRound] = useState(0);
  const [streak, setStreak] = useState(0);

  const load = useCallback(async (id) => {
    try {
      const r = await fetch(`/api/orders/${orderId}/game?c=${encodeURIComponent(code)}&game=${id}`, { cache: "no-store" });
      if (r.ok) { const j = await r.json(); setBoard((b) => ({ ...b, [id]: j })); }
    } catch {}
  }, [orderId, code]);
  useEffect(() => { LIST.forEach((x) => load(x.id)); }, [load]);
  useEffect(() => { try { const s = JSON.parse(localStorage.getItem("pt_game_streak") || "{}"); setStreak(s.n || 0); } catch {} }, []);
  // no scrolling the token page behind the game
  useEffect(() => { const o = document.body.style.overflow; document.body.style.overflow = "hidden"; return () => { document.body.style.overflow = o; }; }, []);
  // order ready: buzz + sound once
  useEffect(() => { if (ready) { vibrate([200, 100, 200]); beep(880, 200, "triangle", 0.1); setTimeout(() => beep(1175, 260, "triangle", 0.1), 220); } }, [ready]);

  const play = async (id) => {
    // iPhone asks once for motion (Chai Pour tilt); must be from this tap
    try { if (id === "pour" && typeof DeviceOrientationEvent !== "undefined" && DeviceOrientationEvent.requestPermission) await DeviceOrientationEvent.requestPermission(); } catch {}
    setGame(id); setResult(null); setRound((n) => n + 1); setScreen("play");
  };

  const ended = async (res) => {
    setScreen("over");
    // daily streak (on this phone)
    try {
      const s = JSON.parse(localStorage.getItem("pt_game_streak") || "{}"), today = dayKey();
      const y = new Date(Date.now() - 86400000).toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
      const n = s.last === today ? s.n : s.last === y ? (s.n || 0) + 1 : 1;
      localStorage.setItem("pt_game_streak", JSON.stringify({ last: today, n })); setStreak(n);
      const bk = `pt_game_best_${game}`; const pb = Number(localStorage.getItem(bk) || 0);
      if (res.score > pb) localStorage.setItem(bk, String(res.score));
      res.personalBest = Math.max(pb, res.score); res.newBest = res.score > pb && res.score > 0;
    } catch {}
    setResult({ ...res });
    try {
      const r = await fetch(`/api/orders/${orderId}/game?c=${encodeURIComponent(code)}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ game, score: res.score }) });
      const j = await r.json().catch(() => ({}));
      if (r.ok) { setResult((x) => ({ ...x, rank: j.rank, saved: true })); setBoard((b) => ({ ...b, [game]: { ...(b[game] || {}), top: j.top, best: j.best } })); }
      else setResult((x) => ({ ...x, saved: false }));
    } catch { setResult((x) => ({ ...x, saved: false })); }
  };

  const share = async () => {
    if (!result?.blob) return;
    const isVid = result.blob.type.startsWith("video");
    await shareFile(result.blob, `paytoken-${game}-${result.score}.${isVid ? (result.blob.type.includes("mp4") ? "mp4" : "webm") : "jpg"}`, `${g.shareText(result.score, g[game])} ${window.location.origin}`);
  };

  const Board = ({ id }) => {
    const b = board[id];
    if (!b?.top) return null;
    return (
      <div className="game-board">
        <b>🏆 {g.top}</b>
        {b.top.length === 0 ? <p>{g.none}</p> : (
          <ol>{b.top.slice(0, 5).map((r, i) => <li key={i} className={r.mine ? "mine" : ""}><span>{["🥇", "🥈", "🥉"][i] || `${i + 1}.`} {r.mine ? g.you : g.token(r.token)}</span><b>{r.score}</b></li>)}</ol>
        )}
      </div>
    );
  };

  const ch = game ? board[game]?.challenge : null;
  const snapUrl = useMemo(() => (result?.blob && result.blob.type.startsWith("image") ? URL.createObjectURL(result.blob) : null), [result?.blob]);
  useEffect(() => () => { if (snapUrl) URL.revokeObjectURL(snapUrl); }, [snapUrl]);
  return (
    <div className="game-layer" role="dialog" aria-modal="true" aria-label={g.title}>
      <div className={`game-strip${ready ? " ready" : ""}`}>
        <span className="game-token">#{token}</span>
        <span>{ready ? g.ready(token) : g.preparing}</span>
        <button type="button" onClick={onClose} aria-label={g.close}>✕</button>
      </div>

      {screen === "menu" && (
        <div className="game-menu">
          <h2>{g.title}</h2>
          <p className="game-sub">{g.sub}</p>
          {streak > 1 && <p className="game-streak">{g.streak(streak)}</p>}
          {LIST.map((x) => {
            const b = board[x.id];
            return (
              <div key={x.id} className="game-card">
                <div className="game-card-top">
                  <span className="game-emoji" aria-hidden="true">{x.emoji}</span>
                  <div><h3>{g[x.id]} <small>{x.cam}</small></h3><p>{g[`${x.id}Desc`]}</p></div>
                </div>
                {b?.challenge && <p className="game-ch">⚡ {g.today}: <b>{b.challenge.name}</b> · {b.challenge.note}</p>}
                <Board id={x.id} />
                <button type="button" className="game-go" onClick={() => play(x.id)}>▶ {g.start}</button>
              </div>
            );
          })}
          <p className="game-note">{g.camNote}</p>
        </div>
      )}

      {screen === "play" && game === "gulp" && <SamosaGulp key={round} challenge={ch} paused={ready} onEnd={ended} t={g} />}
      {screen === "play" && game === "pour" && <ChaiPour key={round} challenge={ch} paused={ready} onEnd={ended} t={g} />}

      {screen === "over" && (
        <div className="game-over">
          <p className="game-over-name">{g[game]}</p>
          <div className="game-score">{result?.score ?? "…"}</div>
          {result?.newBest && <p className="game-newbest">⭐ {g.best}!</p>}
          {result?.rank && <p className="game-rank">{g.rank(result.rank)}</p>}
          {result?.saved === false && <p className="game-sub">{g.notSaved}</p>}
          {snapUrl && <img className="game-snap" src={snapUrl} alt="" />}
          <div className="game-over-btns">
            {result?.blob && <button type="button" className="game-go share" onClick={share}>📤 {g.share}</button>}
            <button type="button" className="game-go" onClick={() => play(game)}>🔁 {g.again}</button>
            <button type="button" className="game-ghost" onClick={() => setScreen("menu")}>{g.other}</button>
          </div>
          <Board id={game} />
        </div>
      )}

      {ready && (
        <div className="game-ready" role="alert">
          <div className="game-ready-card">
            <div className="game-ready-num">#{token}</div>
            <b>{g.ready(token)}</b>
            <button type="button" className="game-go" onClick={onClose}>{g.collect}</button>
          </div>
        </div>
      )}
    </div>
  );
}
