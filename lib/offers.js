// Offers & festivals: the shop's own offers, worked out the same way in the cart (preview) and on the server
// (the real price). Lines: [{ item_id, qty, price }]. The best single offer that applies is used.

export const OFFER_KINDS = {
  pct: { label: "% off the bill", needsValue: true },
  flat: { label: "₹ off above a bill amount", needsValue: true },
  price: { label: "Special price on items", needsValue: true, needsItems: true },
  bxgy: { label: "Buy X, get Y free", needsItems: true },
  combo: { label: "Combo price", needsValue: true, needsItems: true },
  points2: { label: "Double reward points", needsValue: false },
};

// Festivals (Telangana government holiday list 2027, plus New Year, Valentine's day) for reminders and the menu look.
export const THEMES = {
  none: { emoji: "", name: "" },
  newyear: { emoji: "🎆", name: "New Year" },
  sankranti: { emoji: "🪁", name: "Sankranti" },
  republic: { emoji: "🇮🇳", name: "Republic Day" },
  valentine: { emoji: "💝", name: "Valentine's Day" },
  shivaratri: { emoji: "🔱", name: "Maha Shivaratri" },
  ramzan: { emoji: "🌙", name: "Ramzan" },
  holi: { emoji: "🎨", name: "Holi" },
  ugadi: { emoji: "🌿", name: "Ugadi" },
  ramanavami: { emoji: "🏹", name: "Sri Rama Navami" },
  bakrid: { emoji: "🌙", name: "Bakrid" },
  bonalu: { emoji: "🪔", name: "Bonalu" },
  independence: { emoji: "🇮🇳", name: "Independence Day" },
  krishna: { emoji: "🦚", name: "Krishnashtami" },
  ganesh: { emoji: "🐘", name: "Vinayaka Chavithi" },
  bathukamma: { emoji: "🌸", name: "Bathukamma" },
  dasara: { emoji: "🏹", name: "Dasara" },
  diwali: { emoji: "🪔", name: "Diwali" },
  christmas: { emoji: "🎄", name: "Christmas" },
  weekend: { emoji: "🎉", name: "Weekend" },
  happyhour: { emoji: "⏰", name: "Happy hour" },
};
export const FESTIVALS = [
  ["2027-01-01", "newyear"], ["2027-01-15", "sankranti"], ["2027-01-26", "republic"], ["2027-02-14", "valentine"],
  ["2027-03-06", "shivaratri"], ["2027-03-10", "ramzan"], ["2027-03-22", "holi"], ["2027-04-07", "ugadi"], ["2027-04-15", "ramanavami"],
  ["2027-05-17", "bakrid"], ["2027-08-02", "bonalu"], ["2027-08-15", "independence"], ["2027-08-26", "krishna"], ["2027-09-04", "ganesh"],
  ["2027-10-07", "bathukamma"], ["2027-10-09", "dasara"], ["2027-10-29", "diwali"], ["2027-12-25", "christmas"],
  ["2028-01-01", "newyear"], ["2028-01-15", "sankranti"],
];
// Festivals in the next `days` days (for the owner's "create an offer?" reminder).
export function upcomingFestivals(today, days = 10) {
  const t0 = new Date(`${today}T00:00:00Z`).getTime();
  return FESTIVALS.map(([d, key]) => ({ day: d, key, inDays: Math.round((new Date(`${d}T00:00:00Z`).getTime() - t0) / 86400000), ...THEMES[key] }))
    .filter((f) => f.inDays >= 0 && f.inDays <= days);
}

// India time parts for schedule checks.
function istParts(date) {
  const f = new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Kolkata", weekday: "short", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(date);
  const get = (t) => f.find((p) => p.type === t)?.value;
  return { dow: ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].indexOf(get("weekday")), mins: Number(get("hour")) * 60 + Number(get("minute")) };
}
const hm = (s) => { const m = /^(\d{1,2}):(\d{2})/.exec(String(s || "")); return m ? Number(m[1]) * 60 + Number(m[2]) : null; };

// Is the offer on right now? Dates (start / end), optional daily hours ("4–6 PM", may cross midnight), optional weekdays.
export function offerLive(o, now = new Date()) {
  if (!o || o.active === false) return false;
  const t = now.getTime();
  if (o.starts_at && t < new Date(o.starts_at).getTime()) return false;
  if (o.ends_at && t > new Date(o.ends_at).getTime()) return false;
  const { dow, mins } = istParts(now);
  if (Array.isArray(o.days) && o.days.length && !o.days.includes(dow)) return false;
  const a = hm(o.daily_from), b = hm(o.daily_to);
  if (a !== null && b !== null && a !== b) { if (a < b ? mins < a || mins >= b : mins < a && mins >= b) return false; }
  return true;
}

// The ₹ off one offer gives on these lines (0 if it doesn't apply).
export function offerDiscount(o, lines) {
  const items = new Set(Array.isArray(o.item_ids) ? o.item_ids : []);
  const pick = (fn) => lines.filter((l) => l.qty > 0 && l.price > 0 && fn(l));
  const sub = lines.reduce((s, l) => s + l.qty * l.price, 0);
  if (o.min_bill > 0 && sub < o.min_bill) return 0;
  const v = Number(o.value) || 0;
  let off = 0;
  if (o.kind === "pct") {
    const base = (items.size ? pick((l) => items.has(l.item_id)) : pick(() => true)).reduce((s, l) => s + l.qty * l.price, 0);
    off = Math.floor((base * Math.min(90, Math.max(0, v))) / 100);
    if (o.max_off > 0) off = Math.min(off, o.max_off);
  } else if (o.kind === "flat") {
    off = v;
  } else if (o.kind === "price") {
    off = pick((l) => items.has(l.item_id) && l.price > v).reduce((s, l) => s + (l.price - v) * l.qty, 0);
  } else if (o.kind === "bxgy") {
    const buy = Math.max(1, Number(o.buy) || 1), get = Math.max(1, Number(o.get) || 1);
    // per item: every (buy + get) of the same item, the `get` cheapest are free
    for (const l of pick((x) => !items.size || items.has(x.item_id))) off += Math.floor(l.qty / (buy + get)) * get * l.price;
  } else if (o.kind === "combo") {
    const ids = [...items];
    if (ids.length >= 2) {
      const byId = new Map();
      for (const l of pick((x) => items.has(x.item_id))) { const c = byId.get(l.item_id) || { qty: 0, price: l.price }; c.qty += l.qty; c.price = Math.max(c.price, l.price); byId.set(l.item_id, c); }
      if (ids.every((id) => byId.has(id))) {
        const sets = Math.min(...ids.map((id) => byId.get(id).qty));
        const full = ids.reduce((s, id) => s + byId.get(id).price, 0);
        if (full > v) off = sets * (full - v);
      }
    }
  }
  return Math.max(0, Math.min(sub, Math.round(off)));
}

// The best offer for these lines right now: { offer, off, doublePoints }.
export function bestOffer(offers, lines, now = new Date()) {
  const live = (offers || []).filter((o) => offerLive(o, now));
  let best = { offer: null, off: 0, doublePoints: live.some((o) => o.kind === "points2") };
  for (const o of live) {
    if (o.kind === "points2") continue;
    const off = offerDiscount(o, lines);
    if (off > best.off) best = { ...best, offer: o, off };
  }
  return best;
}

// What the owner may save (server side): returns { ok, row } or { ok: false, error }.
export function cleanOffer(b, menuIds = null) {
  const s = (v, n) => String(v ?? "").replace(/[\u0000-\u001f<>]/g, " ").replace(/\s+/g, " ").trim().slice(0, n);
  const int = (v, lo, hi) => { const x = Math.round(Number(v)); return Number.isFinite(x) && x >= lo && x <= hi ? x : null; };
  const name = s(b?.name, 60);
  const kind = b?.kind;
  if (name.length < 2) return { ok: false, error: "Give the offer a name, like \"New Year offer\"." };
  if (!OFFER_KINDS[kind]) return { ok: false, error: "Choose the type of offer." };
  const ids = Array.isArray(b?.item_ids) ? [...new Set(b.item_ids.map((x) => String(x).slice(0, 64)))].slice(0, 30) : [];
  if (menuIds && ids.some((id) => !menuIds.has(id))) return { ok: false, error: "Some items are not on your menu." };
  const row = { name, kind, note: s(b?.note, 140), theme: THEMES[b?.theme] ? b.theme : "none", active: b?.active !== false, stack: b?.stack === true, item_ids: ids,
    value: 0, min_bill: int(b?.min_bill ?? 0, 0, 100000) ?? 0, max_off: int(b?.max_off ?? 0, 0, 100000) ?? 0, buy: 1, get: 1,
    starts_at: null, ends_at: null, daily_from: null, daily_to: null, days: [] };
  if (kind === "pct") { row.value = int(b?.value, 1, 90); if (row.value === null) return { ok: false, error: "Choose a % between 1 and 90." }; }
  if (kind === "flat") { row.value = int(b?.value, 1, 10000); if (row.value === null) return { ok: false, error: "Type the ₹ off." }; if (!(row.min_bill > row.value)) return { ok: false, error: "The bill amount must be more than the ₹ off." }; }
  if (kind === "price") { row.value = int(b?.value, 0, 100000); if (row.value === null) return { ok: false, error: "Type the special price." }; }
  if (kind === "combo") { row.value = int(b?.value, 1, 100000); if (row.value === null) return { ok: false, error: "Type the combo price." }; if (ids.length < 2) return { ok: false, error: "Pick at least 2 items for the combo." }; }
  if (kind === "bxgy") { row.buy = int(b?.buy, 1, 20); row.get = int(b?.get, 1, 20); if (row.buy === null || row.get === null) return { ok: false, error: "Type how many to buy and how many free." }; }
  if (OFFER_KINDS[kind].needsItems && !ids.length && kind !== "bxgy") return { ok: false, error: "Pick the items for this offer." };
  const when = (v) => { if (!v) return null; const d = new Date(v); return Number.isNaN(d.getTime()) ? undefined : d.toISOString(); };
  row.starts_at = when(b?.starts_at); row.ends_at = when(b?.ends_at);
  if (row.starts_at === undefined || row.ends_at === undefined) return { ok: false, error: "Check the start and end time." };
  if (!row.ends_at) return { ok: false, error: "Choose when the offer ends." };
  if (row.starts_at && new Date(row.ends_at) <= new Date(row.starts_at)) return { ok: false, error: "The end must be after the start." };
  const t = (v) => (/^\d{1,2}:\d{2}$/.test(String(v || "")) ? String(v).padStart(5, "0") : null);
  row.daily_from = t(b?.daily_from); row.daily_to = t(b?.daily_to);
  if (!!row.daily_from !== !!row.daily_to) return { ok: false, error: "Give both a from and a to time, or neither." };
  row.days = Array.isArray(b?.days) ? [...new Set(b.days.map(Number).filter((d) => d >= 0 && d <= 6))] : [];
  return { ok: true, row };
}

// Short text for the menu / WhatsApp: "20% off" · "₹20 off on ₹200+" · "Tea ₹10" · "Buy 2 get 1 free" · "Combo ₹25".
export function offerLine(o, names = {}) {
  const list = (o.item_ids || []).map((id) => names[id]).filter(Boolean);
  if (o.kind === "pct") return `${o.value}% off${list.length ? ` on ${list.slice(0, 3).join(", ")}` : ""}${o.min_bill ? ` (bill ₹${o.min_bill}+)` : ""}`;
  if (o.kind === "flat") return `₹${o.value} off on bills of ₹${o.min_bill}+`;
  if (o.kind === "price") return `${list.slice(0, 3).join(", ") || "Selected items"} at ₹${o.value}`;
  if (o.kind === "bxgy") return `Buy ${o.buy} get ${o.get} free${list.length ? `: ${list.slice(0, 3).join(", ")}` : ""}`;
  if (o.kind === "combo") return `${list.join(" + ")} combo ₹${o.value}`;
  if (o.kind === "points2") return "Double reward points";
  return "";
}
