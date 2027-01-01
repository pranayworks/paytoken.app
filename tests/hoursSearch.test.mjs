// Unit tests: shop hours, menu search and time-based suggestions.
import { test } from "node:test";
import assert from "node:assert/strict";
import { isOpenAt, nextOpening, hoursText, timeLabel } from "../lib/hours.js";
import { suggestForHour, searchItems, timeSlot } from "../lib/suggest.js";

const ist = (s) => new Date(`${s}+05:30`); // e.g. "2026-12-14T05:59:00" (a Monday)
const h = { opens_at: "06:00:00", closes_at: "22:00:00", closed_days: [] };

test("open only between opening and closing time (India time)", () => {
  assert.equal(isOpenAt(h, ist("2026-12-14T05:59:00")), false);
  assert.equal(isOpenAt(h, ist("2026-12-14T06:00:00")), true);
  assert.equal(isOpenAt(h, ist("2026-12-14T21:59:00")), true);
  assert.equal(isOpenAt(h, ist("2026-12-14T22:00:00")), false);
});

test("no hours set means open all day; weekly holiday closes the whole day", () => {
  assert.equal(isOpenAt({ opens_at: null, closes_at: null, closed_days: [] }, ist("2026-12-14T03:00:00")), true);
  assert.equal(isOpenAt({ ...h, closed_days: [1] }, ist("2026-12-14T10:00:00")), false, "Monday holiday");
  assert.equal(isOpenAt({ opens_at: null, closes_at: null, closed_days: [1] }, ist("2026-12-14T10:00:00")), false);
});

test("late-night shops that close after midnight", () => {
  const late = { opens_at: "18:00:00", closes_at: "02:00:00", closed_days: [] };
  assert.equal(isOpenAt(late, ist("2026-12-14T17:59:00")), false);
  assert.equal(isOpenAt(late, ist("2026-12-14T23:30:00")), true);
  assert.equal(isOpenAt(late, ist("2026-12-15T01:30:00")), true, "Tuesday 1:30 am is still Monday night");
  assert.equal(isOpenAt(late, ist("2026-12-15T02:00:00")), false);
  // Monday holiday: Monday 1 am belongs to Sunday night (open), Tuesday 1 am belongs to Monday night (closed)
  const lateMonOff = { ...late, closed_days: [1] };
  assert.equal(isOpenAt(lateMonOff, ist("2026-12-14T01:00:00")), true);
  assert.equal(isOpenAt(lateMonOff, ist("2026-12-15T01:00:00")), false);
});

test("tells customers when the shop opens next", () => {
  assert.equal(nextOpening(h, ist("2026-12-14T05:00:00")), "today at 6:00 am");
  assert.equal(nextOpening(h, ist("2026-12-14T22:30:00")), "tomorrow at 6:00 am");
  assert.equal(nextOpening({ ...h, closed_days: [2] }, ist("2026-12-14T22:30:00")), "Wednesday at 6:00 am", "skips Tuesday holiday");
  assert.equal(timeLabel("12:30:00"), "12:30 pm");
  assert.equal(timeLabel("00:05:00"), "12:05 am");
  assert.equal(hoursText({ ...h, closed_days: [0] }), "6:00 am – 10:00 pm · Closed Sun");
});

const menu = [
  { id: "tea", name: "Ginger tea", category: "Tea", price: 15 },
  { id: "cof", name: "Filter coffee", category: "Coffee", price: 20 },
  { id: "sam", name: "Samosa", category: "Snacks", price: 15 },
  { id: "jui", name: "Lemon juice", category: "Beverages", price: 25 },
  { id: "cig", name: "Gold Flake", category: "Cigarettes", price: 20, counter_only: true },
];

test("search finds items by name or category, any case", () => {
  assert.deepEqual(searchItems(menu, "TEA").map((i) => i.id), ["tea"]);
  assert.deepEqual(searchItems(menu, "snack").map((i) => i.id), ["sam"]);
  assert.deepEqual(searchItems(menu, "filtercoffee").map((i) => i.id), ["cof"], "ignores spaces");
  assert.equal(searchItems(menu, "  ").length, menu.length);
  assert.equal(searchItems(menu, "pizza").length, 0);
});

test("suggestions by time of day when there is no order history", () => {
  assert.equal(timeSlot(7).key, "morning");
  assert.equal(timeSlot(2).key, "night");
  assert.deepEqual(suggestForHour([], menu, 8).ids.slice(0, 2), ["tea", "cof"]);
  assert.ok(suggestForHour([], menu, 13).ids.includes("jui"));
  assert.ok(suggestForHour([], menu, 17).ids.includes("sam"));
  assert.ok(!suggestForHour([], menu, 17).ids.includes("cig"), "never suggests counter-only items");
});

test("real orders at this hour beat the time-of-day guess", () => {
  const at = (hr) => new Date(Date.UTC(2026, 11, 13, hr) - 5.5 * 3600000).toISOString(); // hr in India time
  const orders = [
    { paid_at: at(8), items: [{ item_id: "sam", qty: 4 }] },
    { paid_at: at(8), items: [{ item_id: "jui", qty: 3 }] },
    { paid_at: at(15), items: [{ item_id: "cof", qty: 50 }] }, // a different time of day: ignored at 8 am
  ];
  const s = suggestForHour(orders, menu, 8);
  assert.equal(s.basis, "history");
  assert.deepEqual(s.ids.slice(0, 2), ["sam", "jui"]);
});

test("spoken phrases find the item: filler words, numbers, and everyday names", () => {
  assert.deepEqual(searchItems(menu, "one tea please").map((i) => i.id), ["tea"]);
  assert.deepEqual(searchItems(menu, "i want 2 samosa").map((i) => i.id), ["sam"]);
  assert.deepEqual(searchItems(menu, "chai").map((i) => i.id), ["tea"], "chai finds tea");
  assert.deepEqual(searchItems(menu, "give me kaapi").map((i) => i.id), ["cof"], "kaapi finds coffee");
  assert.equal(searchItems(menu, "please give me").length, 0, "only filler: nothing");
  assert.equal(searchItems(menu, "pizza").length, 0);
});
