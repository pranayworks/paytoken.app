// Games on the token page. Scores are kept per order (best of the plays), and only for today's orders.
export const GAMES = {
  gulp: { max: 20000, maxPlays: 60 },
  pour: { max: 20000, maxPlays: 60 },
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
  pour: [
    { id: "high", name: "High Pour Day", note: "Height bonus 1.5×", height: 1.5 },
    { id: "steady", name: "Steady Hands", note: "Smaller fill line, 2× perfect bonus", band: 0.6, perfect: 2 },
    { id: "rush", name: "Rush Hour", note: "Glasses move faster", move: 1.6, all: 1.3 },
    { id: "froth", name: "Froth Master", note: "Froth bonus 2×", froth: 2 },
    { id: "wind", name: "Windy Evening", note: "The stream sways more, scores 1.4×", sway: 1.7, all: 1.4 },
    { id: "cutting", name: "Cutting Chai", note: "Small glasses, quick serves", small: true, all: 1.2 },
    { id: "double", name: "Double Glass", note: "Fill the glass in two pours for a bonus", all: 1.25 },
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
