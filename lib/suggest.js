// "Good for right now" suggestions on the customer menu.
// First choice: what people really ordered at this hour at this shop (last 14 days).
// Until there's enough history: simple time-of-day guesses from item names.

const SLOTS = [
  { from: 5, to: 11, key: "morning", words: ["tea", "chai", "coffee", "idli", "dosa", "upma", "vada", "poha", "bun", "bread", "milk", "breakfast", "pongal", "puri"] },
  { from: 11, to: 16, key: "afternoon", words: ["juice", "lassi", "buttermilk", "majjiga", "soda", "lime", "meals", "rice", "biryani", "cool", "shake", "ice"] },
  { from: 16, to: 20, key: "evening", words: ["samosa", "puff", "bajji", "mirchi", "pakoda", "biscuit", "snack", "tea", "chai", "coffee", "cutlet", "chaat"] },
  { from: 20, to: 29, key: "night", words: ["milk", "badam", "coffee", "tea", "maggi", "noodles", "sandwich", "rose", "dinner"] },
];

export function timeSlot(hourIST) {
  const h = hourIST < 5 ? hourIST + 24 : hourIST;
  return SLOTS.find((s) => h >= s.from && h < s.to) || SLOTS[3];
}

// orders: [{ paid_at, items: [{ item_id, qty }] }]; items: today's orderable menu.
export function suggestForHour(orders, items, hourIST, limit = 4) {
  const valid = new Set(items.filter((i) => !i.counter_only && i.price > 0).map((i) => i.id));
  const count = new Map();
  for (const o of orders) {
    const h = new Date(new Date(o.paid_at).getTime() + 5.5 * 3600000).getUTCHours();
    const diff = Math.min(Math.abs(h - hourIST), 24 - Math.abs(h - hourIST));
    if (diff > 1) continue; // this hour, or the hour either side
    for (const i of o.items || []) if (valid.has(i.item_id)) count.set(i.item_id, (count.get(i.item_id) || 0) + (i.qty || 0));
  }
  const fromHistory = [...count].filter(([, n]) => n >= 3).sort((a, b) => b[1] - a[1]).map(([id]) => id);
  if (fromHistory.length >= 2) return { slot: timeSlot(hourIST).key, ids: fromHistory.slice(0, limit), basis: "history" };

  const slot = timeSlot(hourIST);
  const byWords = items
    .filter((i) => valid.has(i.id))
    .map((i) => ({ id: i.id, score: slot.words.findIndex((w) => `${i.name} ${i.category}`.toLowerCase().includes(w)) }))
    .filter((x) => x.score >= 0)
    .sort((a, b) => a.score - b.score)
    .map((x) => x.id);
  return { slot: slot.key, ids: [...new Set([...fromHistory, ...byWords])].slice(0, limit), basis: "time" };
}

// Menu search: matches any word start in the name or category, ignoring case and spaces.
// Words people say or type that aren't item names ("one tea please", "I want samosa").
const FILLER = new Set(["i", "want", "need", "give", "me", "please", "pls", "a", "an", "the", "one", "two", "three", "some", "and", "with", "get", "order", "add", "can", "have", "bhaiya", "anna", "kavali", "chahiye", "ek", "do"]);
// A few everyday names for the same thing.
const SAME = { chai: "tea", tea: "chai", kaapi: "coffee", coffee: "kaapi", paani: "water", water: "paani", soda: "cool drink", coke: "cola", biscuit: "biscuits", biscuits: "biscuit" };

export function searchItems(items, query) {
  const q = query.trim().toLowerCase();
  if (!q) return items;
  const textOf = (i) => `${i.name} ${i.category} ${i.en || ""}`.toLowerCase(); // shown name and the shop's own name
  const exact = items.filter((i) => {
    const text = textOf(i);
    return text.includes(q) || text.replace(/\s+/g, "").includes(q.replace(/\s+/g, ""));
  });
  if (exact.length) return exact;
  // Nothing for the whole phrase (often with voice): match the real words in it, and their everyday names.
  const words = q.replace(/[^a-z0-9\u0900-\u0d7f ]/g, " ").split(/\s+/).filter((w) => w.length >= 3 && !FILLER.has(w) && !/^\d+$/.test(w));
  if (!words.length) return [];
  const want = [...new Set(words.flatMap((w) => [w, SAME[w]].filter(Boolean)))];
  return items.filter((i) => { const text = textOf(i); return want.some((w) => text.includes(w)); });
}
