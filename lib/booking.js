// Customer table requests ("Reserve a table" on the menu). Shared by the server route and its tests.
import { isOpenAt } from "@/lib/hours";

export const BOOK_DAYS = 30;          // how far ahead a customer can ask
export const BOOK_MIN_AHEAD_MIN = 30; // at least this many minutes from now
export const MAX_GUESTS = 20;

const DATE = /^\d{4}-\d{2}-\d{2}$/, TIME = /^([01]\d|2[0-3]):(00|15|30|45)$/;

// The India date and time (e.g. "2026-12-30", "19:30") → a Date, or null if it isn't a real 15-minute slot.
export function slotDate(date, time) {
  if (typeof date !== "string" || typeof time !== "string" || !DATE.test(date) || !TIME.test(time)) return null;
  const d = new Date(`${date}T${time}:00+05:30`);
  // A date like 30 February rolls over to March: refuse it.
  if (Number.isNaN(d.getTime()) || new Date(d.getTime() + 5.5 * 3600000).toISOString().slice(0, 10) !== date) return null;
  return d;
}

// Why a requested time can't be booked ("" = fine): too soon, too far ahead, or the shop is closed then.
export function slotProblem(shop, at, now = Date.now()) {
  if (!at) return "badTime";
  if (at.getTime() < now + BOOK_MIN_AHEAD_MIN * 60000) return "tooSoon";
  if (at.getTime() > now + BOOK_DAYS * 86400000) return "tooFar";
  if (!isOpenAt(shop, at)) return "closed";
  return "";
}

// Shops that take table requests from the menu: dine-in tables on, at least one table, and not switched off.
export const takesBookings = (shop, hasTables) => !!hasTables && Number(shop?.table_count || 0) > 0 && shop?.bookings_on !== false && !shop?.suspended;
