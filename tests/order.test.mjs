import { test } from "node:test";
import assert from "node:assert/strict";
import { validateLines, priceOrder, popularItemIds } from "../lib/order.js";
import { cleanNotes, hasOptions } from "../lib/options.js";

const menu = [
  { id: "tea", name: "Tea", price: 12, available: true, counter_only: false },
  { id: "coffee", name: "Coffee", price: 20, available: true, counter_only: false },
  { id: "cig", name: "Cigarettes", price: 0, available: true, counter_only: true },
  { id: "gone", name: "Samosa", price: 15, available: false, counter_only: false },
];

test("prices come from the menu, not the customer", () => {
  const { items, amount } = priceOrder([{ itemId: "tea", qty: 2 }, { itemId: "coffee", qty: 1 }], menu);
  assert.equal(amount, 44);
  assert.deepEqual(items.map((i) => [i.name, i.qty, i.price]), [["Tea", 2, 12], ["Coffee", 1, 20]]);
});

test("counter-only, unavailable and unknown items are dropped", () => {
  const { items, amount } = priceOrder([{ itemId: "cig", qty: 1 }, { itemId: "gone", qty: 1 }, { itemId: "x", qty: 1 }], menu);
  assert.equal(items.length, 0);
  assert.equal(amount, 0);
});

test("duplicate lines merge and quantity is capped", () => {
  const { items } = priceOrder([{ itemId: "tea", qty: 15 }, { itemId: "tea", qty: 15 }], menu);
  assert.equal(items[0].qty, 20);
});

test("same tea with different notes stays as separate lines", () => {
  const { items, amount } = priceOrder(
    [{ itemId: "tea", qty: 1, notes: ["Less sugar"] }, { itemId: "tea", qty: 2, notes: [] }, { itemId: "tea", qty: 1, notes: ["Less sugar"] }],
    menu,
  );
  assert.equal(items.length, 2);
  assert.deepEqual(items.map((i) => [i.qty, i.notes]), [[2, ["Less sugar"]], [2, []]]);
  assert.equal(amount, 48);
});

test("unknown and contradictory notes are cleaned", () => {
  assert.deepEqual(cleanNotes(["Less sugar", "No sugar", "<script>", "Strong", "Light"]), ["No sugar", "Strong"]);
  assert.deepEqual(cleanNotes("x"), []);
});

test("drinks get customisation, snacks do not", () => {
  assert.equal(hasOptions("Tea", "Ginger tea"), true);
  assert.equal(hasOptions("Beverages", "Badam milk"), true);
  assert.equal(hasOptions("Snacks", "Samosa"), false);
});

test("bad input is rejected", () => {
  assert.equal(validateLines([]), null);
  assert.equal(validateLines([{ itemId: "tea", qty: 0 }]), null);
  assert.equal(validateLines([{ itemId: "tea", qty: 1.5 }]), null);
  assert.equal(validateLines([{ itemId: 5, qty: 1 }]), null);
  assert.equal(validateLines([{ itemId: "tea", qty: 1, notes: "x" }]), null);
  assert.deepEqual(validateLines([{ itemId: "tea", qty: "2" }]), [{ itemId: "tea", qty: 2, notes: [] }]);
});

test("popular items need at least 2 cups", () => {
  const orders = [{ items: [{ item_id: "tea", qty: 3 }, { item_id: "coffee", qty: 1 }] }, { items: [{ item_id: "coffee", qty: 1 }] }];
  assert.deepEqual(popularItemIds(orders), ["tea", "coffee"]);
});

test("each kind of item gets its own choices", async () => {
  const { optionsFor, cleanNotes } = await import("../lib/options.js");
  assert.ok(optionsFor("Juices", "Orange juice").includes("No ice"));
  assert.ok(!optionsFor("Juices", "Orange juice").includes("Strong"));
  assert.ok(optionsFor("Tiffins", "Masala dosa").includes("Extra chutney"));
  assert.ok(optionsFor("Cakes & pastries", "Black forest pastry").includes("Add candle"));
  assert.deepEqual(optionsFor("Puffs", "Veg puff"), []);
  assert.ok(optionsFor("Drinks", "Cold coffee").includes("No ice"), "cold coffee is a cold drink");
  assert.ok(optionsFor("Lassi & shakes", "Badam milk").includes("Extra hot"), "the item's own name decides");
  assert.deepEqual(cleanNotes(["No ice", "Less ice", "Strong"], optionsFor("Juices", "Orange juice")), ["No ice"], "tea chips can't be sent for a juice");
});

test("server keeps only the item's own choices", async () => {
  const { priceOrder } = await import("../lib/order.js");
  const menu = [{ id: "j", name: "Orange juice", category: "Juices", price: 50, available: true, counter_only: false }];
  const { items } = priceOrder([{ itemId: "j", qty: 1, notes: ["No ice", "Extra hot", "Strong"] }], menu);
  assert.deepEqual(items[0].notes, ["No ice"]);
});

test("every business type's sample menu is valid", async () => {
  const { BUSINESS_TYPES } = await import("../lib/businessTypes.js");
  for (const [k, t] of Object.entries(BUSINESS_TYPES)) {
    for (const [name, cat, price] of t.menu) {
      assert.ok(name.length <= 80 && cat.length <= 40, `${k}: ${name}`);
      assert.ok(Number.isInteger(price) && price >= 0, `${k}: ${name} price`);
    }
  }
  assert.ok(BUSINESS_TYPES.bakery.menu.length > 5 && BUSINESS_TYPES.tiffin.menu.length > 5 && BUSINESS_TYPES.juice.menu.length > 5);
});

test("price list helpers", async () => {
  const { planTitle, planPrice, planOf, monthlyValue, yearlySaving, cleanPlan, DEFAULT_PLANS } = await import("../lib/plans.js");
  const busy = { key: "busy", name: "Busy shop", monthly_price: 499, yearly_price: 4990 };
  assert.equal(planTitle(busy, "yearly"), "Busy shop · Yearly");
  assert.equal(planPrice(busy, "monthly"), 499);
  assert.equal(planPrice({ ...DEFAULT_PLANS[0], monthly_price: null }, "monthly"), null, "no price yet means 'price on request'");
  assert.deepEqual(DEFAULT_PLANS.map((p) => p.monthly_price), [2000, 3800, 4599, 299]);
  assert.equal(planOf("Busy shop · Monthly", [{ name: "Busy" }, busy]).key, "busy", "longest matching name wins");
  assert.equal(planOf("Monthly", [busy]), null);
  assert.equal(monthlyValue(4999, "yearly"), 417);
  assert.equal(yearlySaving(busy).text, "2 months free");
  assert.equal(yearlySaving({ monthly_price: 100, yearly_price: 1300 }), null);
  assert.equal(cleanPlan({ name: "x" }).error, "Give the plan a name");
  assert.ok(cleanPlan({ name: "Chai", monthly_price: "abc" }).error);
  const ok = cleanPlan({ name: "Chai Plus!", monthly_price: "", yearly_price: 2990, features: "UPI\n\n  Tokens  \n<b>x</b>" });
  assert.equal(ok.plan.key, "chai-plus");
  assert.equal(ok.plan.monthly_price, null);
  assert.equal(ok.plan.yearly_price, 2990);
  assert.deepEqual(ok.plan.features, ["UPI", "Tokens", "b x /b"]);
});
