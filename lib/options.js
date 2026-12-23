import { isRestricted } from "./restricted.js";
// Choice chips ("less sugar", "no ice", "extra chutney"…). Which chips an item gets depends on
// what it is, read from its name and category. Used by the customer page and checked on the server.

const GROUPS = [
  { key: "hot", words: ["tea", "coffee", "chai", "milk", "boost", "horlicks", "bournvita"], notes: ["Less sugar", "No sugar", "Strong", "Light", "Extra hot"] },
  { key: "cold", words: ["juice", "shake", "lassi", "soda", "lime", "mojito", "buttermilk", "majjiga", "falooda", "smoothie", "cooler"], notes: ["Less sugar", "No sugar", "Less ice", "No ice"] },
  { key: "tiffin", words: ["idli", "dosa", "vada", "upma", "poori", "puri", "pongal", "uttapam", "pesarattu", "meals", "biryani", "rice", "parotta", "chapati", "roti"], notes: ["Extra chutney", "Extra sambar", "Less spicy", "Parcel"] },
  { key: "cake", words: ["cake", "pastry", "brownie", "cupcake", "muffin"], notes: ["Add candle", "Pack as gift", "Pack separately"] },
];

// Spice level for items the owner marks "ask spice level" (biryani, curries…): the customer picks one.
export const SPICE_LEVELS = ["Mild", "Medium spicy", "Extra spicy"];

// Every chip that exists, in display order.
export const NOTE_OPTIONS = [...SPICE_LEVELS, ...new Set(GROUPS.flatMap((g) => g.notes))];

// Pairs where the second choice is dropped when the first is picked.
const CONFLICTS = [["No sugar", "Less sugar"], ["Strong", "Light"], ["No ice", "Less ice"], ["Extra spicy", "Medium spicy"], ["Extra spicy", "Mild"], ["Medium spicy", "Mild"], ["Mild", "Less spicy"]];

// Packaged drinks and snacks (Thums Up, Coke, water bottles, chips packets…): sold sealed, so no choices.
const PACKAGED = /\b(thums ?up|thumbs ?up|coke|coca[- ]?cola|campa( cola)?|pepsi|sprite|fanta|limca|7 ?up|seven ?up|mirinda|mountain ?dew|bovonto|maaza|frooti|slice|appy( fizz)?|paper ?boat|red ?bull|sting|monster|bisleri|kinley|aquafina|bailley|mineral water|lays|kurkure|bingo|uncle chips|haldiram'?s?|parle|good ?day|oreo|dairy ?milk|kitkat|5 ?star|munch|cadbury|chewing gum)\b/i;
// Generic words only count in the item's own name ("Water bottle", "Chips packet"), not in a category like "Soft drinks".
const PACKED_WORDS = /\b(bottled?|cans?|tins?|packets?|packed|packaged|mineral water|water bottle)\b/i;

// Whole words only ("rice" must not match "price", "tea" must not match "steam"); plurals count ("teas", "dosas").
const hasWord = (text, w) => new RegExp(`(^|[^a-z])${w}(e?s)?([^a-z]|$)`).test(text);
const groupFor = (category = "", name = "") => {
  const n = String(name).toLowerCase(), text = `${category} ${name}`.toLowerCase();
  if (isRestricted(name, category)) return null; // cigarettes, tobacco, alcohol, medicines: no sugar / cooking choices
  if (PACKAGED.test(name) || PACKED_WORDS.test(name)) return null; // sealed bottles, cans and packets: nothing to customise
  if (/\b(cold|iced)\b/.test(n)) return GROUPS.find((g) => g.key === "cold"); // cold coffee, iced tea
  // the item's own name decides first (e.g. "Badam milk" under "Beverages" is a hot drink)
  return GROUPS.find((g) => g.words.some((w) => hasWord(n, w))) || GROUPS.find((g) => g.words.some((w) => hasWord(text, w))) || null;
};

export const optionsFor = (category, name, spice = false) => isRestricted(name, category) ? [] : [...(spice ? SPICE_LEVELS : []), ...(groupFor(category, name)?.notes || [])];
export const hasOptions = (category, name, spice = false) => optionsFor(category, name, spice).length > 0;

// Keeps only known notes (only this item's chips, when allowed is given), removes duplicates
// and contradictions, and returns them in a fixed order.
export function cleanNotes(notes, allowed = NOTE_OPTIONS) {
  if (!Array.isArray(notes)) return [];
  const set = new Set(notes.filter((n) => allowed.includes(n)));
  for (const [keep, drop] of CONFLICTS) if (set.has(keep)) set.delete(drop);
  return NOTE_OPTIONS.filter((n) => set.has(n));
}

// One cart line per item + notes combination.
export const lineKey = (itemId, notes = []) => `${itemId}|${cleanNotes(notes).join(",")}`;
