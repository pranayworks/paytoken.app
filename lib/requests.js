// "Need anything?" — small extras a customer ordering from WhatsApp asks the shop for (spoon, tissue…).
// Fixed codes keep it one tap and in every language; the short note covers anything else.
export const REQUESTS = ["spoon", "tissue", "pack", "plate"];
export const REQUEST_ICONS = { spoon: "🥄", tissue: "🧻", pack: "🥡", plate: "🍽️" };
export const NOTE_MAX = 60;

// Keeps only known codes, once each, in a fixed order.
export function cleanRequests(list) {
  if (!Array.isArray(list)) return [];
  const set = new Set(list.filter((r) => typeof r === "string"));
  return REQUESTS.filter((r) => set.has(r));
}

// A short plain note for the staff: no links, no line breaks or control characters, at most 60 characters.
export function cleanRequestNote(s) {
  if (typeof s !== "string") return "";
  let v = s.replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u202a-\u202e\u2066-\u2069]/g, " ");
  v = v.replace(/\b(?:https?:\/\/|www\.)\S*/gi, " ").replace(/[<>]/g, " ").replace(/\s+/g, " ").trim();
  return [...v].slice(0, NOTE_MAX).join("").trim();
}

// English labels for the kitchen screen, slip and owner exports.
export const REQUEST_EN = { spoon: "Spoon", tissue: "Tissue", pack: "Pack well", plate: "Extra plate" };
export const requestsText = (codes = [], note = "", label = (c) => REQUEST_EN[c] || c) =>
  [...cleanRequests(codes).map((c) => `${REQUEST_ICONS[c]} ${label(c)}`), ...(note ? [`✏️ ${note}`] : [])].join(" · ");
