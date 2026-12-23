// Guesses a menu category from an item's name ("Ginger tea" → Tea, "Thums Up" → Cool drinks, "Gold Flake" → Cigarettes).
// Uses the shop's own category name when it already has a matching one ("Teas", "Chai", "Beverages"…).
const RULES = [
  ["Cigarettes", /\b(cigarettes?|gold ?flake|classic|marlboro|navy ?cut|wills|bristol|four ?square|capstan|benson|davidoff|beedis?|bidis?)\b/i],
  ["Pan", /\b(pan|paan|meetha pan|sweet pan|gutk?ha|zarda|khaini|mawa)\b/i],
  ["Cool drinks", /\b(thums ?up|thumbs ?up|coke|coca[- ]?cola|campa|pepsi|sprite|fanta|limca|7 ?up|mirinda|mountain ?dew|bovonto|maaza|frooti|slice|appy|paper ?boat|red ?bull|sting|soda|cool ?drinks?|soft ?drinks?)\b/i],
  ["Water", /\b(water|bisleri|kinley|aquafina|bailley)\b/i],
  ["Juices & shakes", /\b(juice|shake|milkshake|lassi|smoothie|mojito|cooler|falooda|buttermilk|majjiga|lime|nimbu|sugarcane|cold coffee|iced)\b/i],
  ["Coffee", /\b(coffee|espresso|cappuccino|latte|filter kaapi|kaapi|mocha)\b/i],
  ["Tea", /\b(tea|chai|chaha|irani|masala tea|ginger tea|elaichi|lemon tea|green tea|black tea|sulaimani|kadak)\b/i],
  ["Milk & health drinks", /\b(milk|boost|horlicks|bournvita|badam|complan|rose milk|haldi)\b/i],
  ["Tiffins", /\b(idli|dosa|vada|upma|poori|puri|pongal|uttapam|pesarattu|bonda|punugulu|mysore bajji|pulihora|chapati|roti|parotta|paratha)\b/i],
  ["Meals", /\b(meals?|biryani|fried rice|pulao|thali|curd rice|rice|noodles|manchurian|curry)\b/i],
  ["Biscuits & bakery", /\b(biscuits?|osmania|rusk|bun|cake|pastry|puff|khari|cookie|bread|toast|muffin|brownie|dil ?pasand|good ?day|parle|oreo|marie)\b/i],
  ["Snacks", /\b(samosa|bajji|mirchi|pakod?a|pakora|cutlet|kachori|chips|lays|kurkure|bingo|namkeen|maggi|sandwich|egg|omelette|french fries|fries|popcorn|corn|spring roll|roll)\b/i],
  ["Chocolates & sweets", /\b(chocolates?|dairy ?milk|kitkat|5 ?star|munch|cadbury|sweets?|laddu|jalebi|gulab jamun|halwa|chikki|candy|chewing gum)\b/i],
];
// Words that mean the same section in different shops.
const SAME = { Tea: ["tea", "teas", "chai", "chais", "hot drinks", "hot beverages"], "Cool drinks": ["cool drinks", "cold drinks", "soft drinks", "beverages", "drinks", "aerated drinks"],
  Coffee: ["coffee", "coffees"], Snacks: ["snacks", "snack", "chaat", "fast food"], Tiffins: ["tiffins", "tiffin", "breakfast"], Meals: ["meals", "lunch", "food", "main course"],
  "Juices & shakes": ["juices", "juice", "shakes", "juices & shakes", "fresh juices"], "Biscuits & bakery": ["bakery", "biscuits", "cakes"], Cigarettes: ["cigarettes", "cigarette", "smokes", "smoking"],
  "Milk & health drinks": ["milk", "milk drinks", "health drinks"], Water: ["water"], Pan: ["pan", "paan", "pan shop"], "Chocolates & sweets": ["chocolates", "sweets", "desserts"] };

const norm = (s) => String(s || "").toLowerCase().replace(/\s+/g, " ").trim();

export function guessCategory(name, existing = []) {
  const n = String(name || "");
  const hit = RULES.find(([, re]) => re.test(n));
  if (!hit) return "";
  const want = hit[0];
  const names = [...new Set(existing.filter(Boolean))];
  const alias = new Set([norm(want), ...(SAME[want] || [])]);
  // Prefer the shop's own section name for this kind of item.
  return names.find((c) => alias.has(norm(c)) || alias.has(norm(c).replace(/s$/, ""))) || want;
}
