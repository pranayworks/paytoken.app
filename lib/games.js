// Games on the token page. Scores are kept per order (best of the plays), and only for today's orders.
export const GAMES = {
  gulp: { max: 20000, maxPlays: 60 },
  tower: { max: 50000, maxPlays: 80 },
};

// A different challenge every day (same for everyone at every shop that day).
const CHALLENGES = {
  gulp: [
    { id: "samosa", name: "Samosa Day", note: "Samosas are worth double", mult: { samosa: 2 } },
    { id: "chilli", name: "Chilli Storm", note: "More chillies, but every bite scores 1.5×", chilli: 1.8, all: 1.5 },
    { id: "speed", name: "Rush Hour", note: "Everything flies faster", speed: 1.35, all: 1.3 },
    { id: "golden", name: "Golden Hour", note: "Golden samosas everywhere", golden: 3 },
    { id: "tea", name: "Tea Time", note: "Tea cups are worth triple", mult: { tea: 3 } },
    { id: "combo", name: "Combo Mania", note: "Combos give double bonus", combo: 2 },
    { id: "biscuit", name: "Biscuit Blitz", note: "Biscuits rain down, worth double", mult: { biscuit: 2 }, biscuit: 2 },
  ],
  tower: [
    { id: "speed", name: "Speed Day", note: "Glasses swing faster, every glass scores 1.3×", speed: 1.25, all: 1.3 },
    { id: "perfect", name: "Perfect Day", note: "Perfect drops give double bonus", perfect: 2 },
    { id: "wide", name: "Big Glasses", note: "Wider glasses to start, easy tall towers", wide: 1.25 },
    { id: "golden", name: "Golden Layers", note: "Every 10th glass is golden ⭐ (big bonus)", golden: true },
    { id: "slippery", name: "Slippery Counter", note: "Speeds up quickly, scores 1.5×", ramp: 2, all: 1.5 },
    { id: "tiny", name: "Cutting Chai", note: "Small glasses, every glass scores 1.6×", tiny: true, all: 1.6 },
    { id: "night", name: "Night Shift", note: "Golden layers and 1.2× score", golden: true, all: 1.2 },
  ],
};
export function challengeFor(game, day) {
  const list = CHALLENGES[game] || [];
  if (!list.length) return null;
  const d = new Date(`${day}T00:00:00Z`);
  const n = Math.floor(d.getTime() / 86400000);
  return list[((n % list.length) + list.length) % list.length];
}

// The score a customer may save: a whole number in range, or null.
export function cleanScore(game, score) {
  const g = GAMES[game];
  const s = Number(score);
  if (!g || !Number.isFinite(s)) return null;
  const v = Math.round(s);
  return v >= 0 && v <= g.max ? v : null;
}
