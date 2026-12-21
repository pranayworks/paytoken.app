import "server-only";
import { createHash, createHmac } from "node:crypto";
import { safeEqual } from "@/lib/secure";

// Staff attendance by QR. The shop's counter screen shows a QR that changes every 30 seconds, so a photo of it
// can't be used later from home. The code is made from the shop id and the time, locked with a server key.
export const SLOT_MS = 30 * 1000;
const key = () => createHash("sha256").update("paytoken-attendance-v1:" + (process.env.ATTENDANCE_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY || "")).digest();
export const slotNow = (now = Date.now()) => Math.floor(now / SLOT_MS);
export const codeFor = (shopId, slot) => createHmac("sha256", key()).update(`${shopId}:${slot}`).digest("hex").slice(0, 12);

// A scanned code stays good for 5 minutes (time to sign in on a new phone), never a future one.
// The QR on the counter keeps changing, so a photo sent home is useless after that.
export const CODE_LIFE_SLOTS = 10;
export function codeOk(shopId, slot, code, now = Date.now()) {
  const cur = slotNow(now);
  const s = Number(slot);
  if (!Number.isInteger(s) || s > cur || cur - s > CODE_LIFE_SLOTS || typeof code !== "string") return false;
  return safeEqual(codeFor(shopId, s), code);
}

export const indiaDay = (d = new Date()) => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit" }).format(d);
export const indiaClock = (d) => new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Kolkata", hour: "2-digit", minute: "2-digit", hour12: false }).format(new Date(d));

// Minutes late against the shift start ("HH:MM", India time); 0 when on time or no start time is set.
export function minutesLate(inAt, shiftStart, graceMin = 15) {
  if (!shiftStart) return 0;
  const [h, m] = String(shiftStart).split(":").map(Number);
  const [ih, im] = indiaClock(inAt).split(":").map(Number);
  const late = ih * 60 + im - (h * 60 + m);
  return late > graceMin ? late : 0;
}

// "HH:MM[:SS]" → minutes after midnight, or null.
export const toMin = (t) => {
  const m = /^(\d{1,2}):(\d{2})/.exec(String(t || ""));
  return m ? Number(m[1]) * 60 + Number(m[2]) : null;
};
export const nowMin = (d = new Date()) => { const [h, m] = indiaClock(d).split(":").map(Number); return h * 60 + m; };
export const label = (min) => { const h = Math.floor(min / 60) % 24, m = min % 60; return `${((h + 11) % 12) + 1}:${String(m).padStart(2, "0")} ${h < 12 ? "am" : "pm"}`; };
export const EARLY_ENTRY_MIN = 60; // entry opens 1 hour before the shift starts
export const EXIT_GRACE_MIN = 10;  // leaving up to 10 minutes before the shift ends still counts

// What a staff member may do right now. shift = { start, end } in minutes (either may be null).
// today = today's row for this person or null. Returns { canIn, canOut, why, early }.
export function attendanceRules(shift, today, now = new Date()) {
  const n = nowMin(now);
  const { start, end } = shift;
  if (today?.out_at) return { canIn: false, canOut: false, why: "doneToday" };
  if (today && !today.out_at) {
    const early = end != null && (start == null || end > start) && n < end - EXIT_GRACE_MIN;
    return { canIn: false, canOut: true, early, endsAt: end != null ? label(end) : "" };
  }
  if (start != null && n < start - EARLY_ENTRY_MIN) return { canIn: false, canOut: false, why: "tooEarly", opensAt: label(start - EARLY_ENTRY_MIN) };
  if (end != null && (start == null || end > start) && n >= end) return { canIn: false, canOut: false, why: "shiftOver", endedAt: label(end) };
  return { canIn: true, canOut: false };
}
