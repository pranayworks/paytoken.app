import "server-only";
import { createHash, createHmac } from "node:crypto";
import { safeEqual } from "@/lib/secure";

// Staff attendance by QR. The shop's counter screen shows a QR that changes every 30 seconds, so a photo of it
// can't be used later from home. The code is made from the shop id and the time, locked with a server key.
export const SLOT_MS = 30 * 1000;
const key = () => createHash("sha256").update("paytoken-attendance-v1:" + (process.env.ATTENDANCE_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY || "")).digest();
export const slotNow = (now = Date.now()) => Math.floor(now / SLOT_MS);
export const codeFor = (shopId, slot) => createHmac("sha256", key()).update(`${shopId}:${slot}`).digest("hex").slice(0, 12);

// A scanned code is good for this 30-second slot and the one before (a slow phone), never a future one.
export function codeOk(shopId, slot, code, now = Date.now()) {
  const cur = slotNow(now);
  const s = Number(slot);
  if (!Number.isInteger(s) || s > cur || cur - s > 2 || typeof code !== "string") return false;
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
