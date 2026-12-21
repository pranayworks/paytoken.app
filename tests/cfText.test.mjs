import { test } from "node:test";
import assert from "node:assert/strict";
// Cashfree refuses names with "·", "₹", brackets or apostrophes; AutoPay must still be created.
test("AutoPay names are cleaned for Cashfree", async () => {
  const src = (await import("node:fs")).readFileSync(new URL("../lib/cashfree.js", import.meta.url), "utf8");
  const body = src.match(/export const cfText = ([\s\S]*?\n};)/)[1];
  const cfText = eval(body);
  assert.equal(cfText("Chai · Monthly ₹799", 40, "Paytoken plan"), "Chai Monthly 799");
  assert.equal(cfText("Busy shop (₹1,799)", 40, "x"), "Busy shop 1 799");
  assert.equal(cfText("₹", 40, "Paytoken plan"), "Paytoken plan");
  assert.equal(cfText("Ravi's Tea Point", 60, "s"), "Ravi s Tea Point");
  assert.match(cfText("a".repeat(100), 40, "x"), /^a{40}$/);
});
