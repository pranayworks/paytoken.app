// Parts of the customer menu the shop owner can turn on or off (shops.menu_opts, database update 067).
// A missing key means ON, so every shop gets the full new menu until the owner turns something off.
export const MENU_OPTS = [
  { key: "dark", label: "Dark premium look", help: "Dark background with gold accents. Off = light look. Customers can still switch with 🌙." },
  { key: "anim", label: "Smooth animations", help: "Items slide in, + pops, the item flies into the cart." },
  { key: "photos", label: "Big food photos", help: "Large photo cards. Off = a compact list (good when you have few photos)." },
  { key: "quick", label: "Quick add + categories that follow", help: "+ right on each item; category bar follows as customers scroll." },
  { key: "live", label: "Live info", help: "\"Popular now\" row, today's specials, and \"just sold out\" updates without refreshing." },
  { key: "crowd", label: "Crowd meter", help: "\"No wait\" / \"Busy · about 8 min\" bar that updates live. Needs \"Wait time on the menu\" on." },
  { key: "tod", label: "Time-of-day menu", help: "Morning shows tea and breakfast first, evening shows snacks first, with a greeting." },
  { key: "filters", label: "Quick filters", help: "Veg, Non-veg, Under ₹50, Spicy, Bestsellers buttons." },
  { key: "voice", label: "Voice search", help: "A mic in the search bar: customers say the item in Telugu, Hindi or English." },
  { key: "favs", label: "Favourites & \"Your usual\"", help: "Customers ❤️ items; their favourites and last order show on top." },
  { key: "sheet", label: "Item details", help: "Tap an item for a big photo, details and choices; swipe to the next item." },
  { key: "combo", label: "Combos & add-ons", help: "\"Goes well with…\" and \"Add a samosa for ₹15?\" suggestions." },
  { key: "token_fun", label: "Fun token screen", help: "After paying: animated token, confetti and live Making → Ready steps." },
  { key: "games", label: "Games while waiting", help: "Games on the token page (Samosa Gulp with the camera, Chai Tower with taps) and today's top scorers. The game stops when the order is ready." },
];
const KEYS = new Set(MENU_OPTS.map((o) => o.key));

// Is this part ON for this shop? (shop.menu_opts from the menu API)
export const menuOpt = (shop, key) => (shop?.menu_opts && typeof shop.menu_opts === "object" ? shop.menu_opts[key] !== false : true);

// Only known keys, only true/false (what the owner may save).
export function cleanMenuOpts(v) {
  const out = {};
  if (v && typeof v === "object" && !Array.isArray(v)) for (const [k, x] of Object.entries(v)) if (KEYS.has(k) && typeof x === "boolean") out[k] = x;
  return out;
}

// Morning / afternoon / evening / night, by India time.
export function daySlot(date = new Date()) {
  const h = Number(new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Kolkata", hour: "numeric", hourCycle: "h23" }).format(date));
  return h >= 5 && h < 11 ? "morning" : h >= 11 && h < 16 ? "afternoon" : h >= 16 && h < 20 ? "evening" : "night";
}

const WORDS = {
  morning: ["tea", "chai", "coffee", "breakfast", "tiffin", "idli", "dosa", "upma", "vada", "poori", "puri", "pongal", "milk", "bread", "bun", "biscuit", "boost", "bournvita"],
  afternoon: ["meal", "rice", "biryani", "thali", "lunch", "curry", "roti", "chapati", "juice", "lassi", "buttermilk", "soda", "cool", "shake"],
  evening: ["snack", "samosa", "puff", "bajji", "pakoda", "chaat", "fries", "roll", "momo", "cutlet", "mirchi", "sandwich", "starter"],
  night: ["dinner", "biryani", "rice", "roti", "curry", "noodle", "fried rice", "parotta", "dessert", "ice cream", "kulfi", "sweet", "shake"],
};
// Categories in the best order for now: the ones that fit the time of day come first; the rest keep the owner's order.
export function orderCategories(cats, items, slot) {
  const words = WORDS[slot] || [];
  const score = (c) => {
    const text = [c, ...items.filter((i) => i.enCat === c || i.category === c).map((i) => i.en || i.name)].join(" ").toLowerCase();
    return words.reduce((n, w) => n + (String(c).toLowerCase().includes(w) ? 5 : 0) + (text.includes(w) ? 1 : 0), 0);
  };
  return cats.map((c, i) => ({ c, i, s: score(c) })).sort((a, b) => b.s - a.s || a.i - b.i).map((x) => x.c);
}
