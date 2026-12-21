import { test } from "node:test";
import assert from "node:assert/strict";
const { summaryText } = await import("../lib/voiceSummary.js");
test("voice summary sentence in English, Telugu and Hindi", () => {
  const d = { shopName: "Ravi Tea", revenue: 8450, orders: 212, top: "Irani chai", topQty: 140, busyHour: 17, yesterday: 8000 };
  assert.equal(summaryText("en", d), "Today at Ravi Tea: 8450 rupees from 212 orders. Best seller: Irani chai, 140 sold. Busiest hour: 5 PM. 6 percent more than yesterday.");
  assert.match(summaryText("te", d), /8450 రూపాయలు, 212 ఆర్డర్లు/);
  assert.match(summaryText("hi", d), /8450 रुपये, 212 ऑर्डर/);
});
