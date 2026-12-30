// Customer menu style: owner switches (missing = on), cleaning what's saved, time-of-day order, menu API passes them.
import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { db, resetDb } from "./fakeDb.mjs";

const { menuOpt, cleanMenuOpts, daySlot, orderCategories, MENU_OPTS } = await import("../../lib/menuOpts.js");
const menu = await import("../../app/api/shops/[shopId]/menu/route.js");
const SHOP = "eeeeeeee-0000-4000-8000-000000000067";
beforeEach(() => {
  resetDb();
  db.shops.push({ id: SHOP, name: "Dyn Tea", owner_id: "o67", payment_mode: "test", accepting_orders: true, features: [], menu_opts: { voice: false } });
  db.menu_items.push({ id: "m1", shop_id: SHOP, name: "Tea", category: "Tea", price: 12, available: true });
});

test("switches: missing means on, false means off, only known true/false keys are saved", () => {
  assert.equal(menuOpt({}, "anim"), true);
  assert.equal(menuOpt(null, "anim"), true);
  assert.equal(menuOpt({ menu_opts: { anim: false } }, "anim"), false);
  assert.equal(menuOpt({ menu_opts: { anim: true } }, "anim"), true);
  assert.deepEqual(cleanMenuOpts({ anim: false, hacker: true, dark: "yes", photos: true }), { anim: false, photos: true });
  assert.deepEqual(cleanMenuOpts([1, 2]), {});
  assert.equal(MENU_OPTS.length, 13);
});

test("time of day: India hours, and fitting categories come first", () => {
  assert.equal(daySlot(new Date("2026-12-30T02:00:00Z")), "morning"); // 7:30 am IST
  assert.equal(daySlot(new Date("2026-12-30T07:30:00Z")), "afternoon"); // 1 pm
  assert.equal(daySlot(new Date("2026-12-30T12:30:00Z")), "evening"); // 6 pm
  assert.equal(daySlot(new Date("2026-12-30T17:30:00Z")), "night"); // 11 pm
  const cats = ["Meals", "Snacks", "Tea & Coffee", "Cool drinks"];
  const items = [{ en: "Samosa", enCat: "Snacks" }, { en: "Veg meals", enCat: "Meals" }, { en: "Tea", enCat: "Tea & Coffee" }];
  assert.equal(orderCategories(cats, items, "morning")[0], "Tea & Coffee");
  assert.equal(orderCategories(cats, items, "afternoon")[0], "Meals");
  assert.equal(orderCategories(cats, items, "evening")[0], "Snacks");
  assert.deepEqual(orderCategories(["A", "B"], [], "night"), ["A", "B"], "no match keeps the owner's order");
});

test("menu API sends the owner's choices and the live wait for the crowd meter; wait time off hides both", async () => {
  const r = await menu.GET(new Request(`https://x.test/api/shops/${SHOP}/menu`), { params: Promise.resolve({ shopId: SHOP }) });
  const j = await r.json();
  assert.equal(r.status, 200);
  assert.deepEqual(j.shop.menu_opts, { voice: false });
  assert.ok(j.shop.wait, "wait sent for the crowd meter");
  db.shops[0].show_wait = false;
  const j2 = await (await menu.GET(new Request(`https://x.test/api/shops/${SHOP}/menu`), { params: Promise.resolve({ shopId: SHOP }) })).json();
  assert.equal(j2.shop.wait, undefined, "owner turned wait time off: no meter");
});
