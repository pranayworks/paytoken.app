// Night prices: the shop chooses hours (e.g. 12 am–5 am) and an increase (+₹5 or +10%), for all items or some categories.
// Prices are worked out by the server, so the menu, the bill and the payment always match.
const toMin = (t) => { const m = /^(\d{1,2}):(\d{2})$/.exec(String(t || "")); return m ? Number(m[1]) * 60 + Number(m[2]) : null; };
const indiaMin = (now) => { const p = new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Kolkata", hour: "2-digit", minute: "2-digit", hour12: false }).formatToParts(now); const h = Number(p.find((x) => x.type === "hour").value) % 24; return h * 60 + Number(p.find((x) => x.type === "minute").value); };

export function cleanNight(v) {
  if (!v || typeof v !== "object") return null;
  const from = toMin(v.from), to = toMin(v.to);
  const mode = v.mode === "pct" ? "pct" : "rs";
  const value = Math.round(Number(v.value) || 0);
  if (from === null || to === null || from === to) return null;
  if (!(value >= 1 && value <= (mode === "pct" ? 100 : 500))) return null;
  const cats = Array.isArray(v.cats) ? [...new Set(v.cats.filter((c) => typeof c === "string").map((c) => c.trim().slice(0, 40)).filter(Boolean))].slice(0, 30) : [];
  return { on: v.on === true, from: v.from, to: v.to, mode, value, cats };
}

// Is it night-price time now? Works across midnight (23:00 → 05:00).
export function nightOn(cfg, now = new Date()) {
  const c = cleanNight(cfg);
  if (!c?.on) return false;
  const m = indiaMin(now), f = toMin(c.from), t = toMin(c.to);
  return f < t ? m >= f && m < t : m >= f || m < t;
}

const sameCat = (a, b) => String(a || "").trim().toLowerCase() === String(b || "").trim().toLowerCase();
// The price right now for one item (whole rupees).
export function nightPrice(item, cfg, now = new Date()) {
  if (!nightOn(cfg, now)) return item.price;
  const c = cleanNight(cfg);
  if (c.cats.length && !c.cats.some((x) => sameCat(x, item.category))) return item.price;
  return c.mode === "pct" ? Math.round(item.price * (1 + c.value / 100)) : item.price + c.value;
}

const label = (t) => { const m = toMin(t); const h = Math.floor(m / 60), mm = m % 60; return `${h % 12 || 12}${mm ? `:${String(mm).padStart(2, "0")}` : ""} ${h < 12 ? "am" : "pm"}`; };
// What the customer is told: "Night prices till 5 am (+₹5)".
export function nightNote(cfg, now = new Date()) {
  if (!nightOn(cfg, now)) return null;
  const c = cleanNight(cfg);
  return { until: label(c.to), from: label(c.from), extra: c.mode === "pct" ? `+${c.value}%` : `+₹${c.value}`, some: c.cats.length > 0 };
}
