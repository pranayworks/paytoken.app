// Cart pairing, bulk menu paste, restricted items.
import { test } from "node:test";
import assert from "node:assert/strict";
const { pairFor } = await import("@/lib/pairing");
const { isRestricted } = await import("@/lib/restricted");

const items = [{ id: 1, en: "Tea", enCat: "Tea", price: 12 }, { id: 2, en: "Samosa", enCat: "Snacks", price: 15 }, { id: 3, en: "Osmania biscuit", enCat: "Snacks", price: 10 }, { id: 4, en: "Gold Flake", enCat: "Cigarettes", price: 20 }];
test("suggestion goes with the cart, never tobacco", () => {
  assert.equal(pairFor([items[0]], items, (i) => i.id !== 1).en, "Osmania biscuit");
  assert.equal(pairFor([items[1]], items, (i) => i.id !== 2).en, "Tea");
  assert.equal(pairFor([], items, () => true), null);
  assert.equal(pairFor([items[0]], [items[0], items[3]], (i) => i.id !== 1), null);
});
test("tobacco, alcohol and medicines are counter only", () => {
  for (const n of ["Gold Flake", "Cigarettes", "Classic Milds", "Beer", "Dolo 650"]) assert.ok(isRestricted(n), n);
  for (const n of ["Ginger tea", "Samosa", "Kings special tea", "Smoked chicken roll"]) assert.ok(!isRestricted(n), n);
});
