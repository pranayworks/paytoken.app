// Order on WhatsApp: links, shop codes and messages.
import { test } from "node:test";
import assert from "node:assert/strict";
import { shopCode, parseShopCode, codeRange, menuLink, waOrderLink, autoReplyText, botReply } from "../lib/waOrder.js";
import { hasFeature, canPickTime, FEATURE_KEYS } from "../lib/features.js";

const ID = "abcd1234-5678-4abc-8def-0123456789ab";

test("shop code round-trips and only matches a real code", () => {
  assert.equal(shopCode(ID), "PT-ABCD1234");
  assert.equal(parseShopCode(`Hi Ravi Tea (${shopCode(ID)})`), "abcd1234");
  assert.equal(parseShopCode("hi pt-abcd1234 please"), "abcd1234", "any case");
  assert.equal(parseShopCode("Hi"), null);
  assert.equal(parseShopCode("PT-XYZ12345"), null, "not hex");
  assert.equal(parseShopCode("PT-abcd12345"), null, "too long");
  assert.equal(parseShopCode(null), null);
  const [lo, hi] = codeRange("abcd1234");
  assert.ok(lo <= ID && ID <= hi, "the shop id is inside its code range");
  assert.ok(!("abcd1235-0000-4000-8000-000000000000" <= hi), "the next code is outside");
});

test("menu link uses the short link when there is one, and always marks WhatsApp", () => {
  assert.equal(menuLink("https://p.test/", { id: ID, slug: "ravi-tea" }), "https://p.test/ravi-tea?via=wa");
  assert.equal(menuLink("https://p.test", { id: ID, slug: null }), `https://p.test/s/${ID}?via=wa`);
});

test("token link: shop's own WhatsApp first, else Paytoken's number with the shop code, else nothing", () => {
  assert.equal(waOrderLink({ shopId: ID, shopName: "Ravi", shopPhone: "9876543210", botNumber: "919000000001" }), "https://wa.me/919876543210?text=Hi");
  const bot = waOrderLink({ shopId: ID, shopName: "Ravi\nTea", shopPhone: null, botNumber: "+91 90000 00001" });
  assert.equal(bot, `https://wa.me/919000000001?text=${encodeURIComponent("Hi Ravi Tea (PT-ABCD1234)")}`);
  assert.equal(parseShopCode(decodeURIComponent(bot.split("text=")[1])), "abcd1234", "the bot can read the code back");
  assert.equal(waOrderLink({ shopId: ID, shopName: "Ravi", shopPhone: "12345", botNumber: "" }), "", "bad number, no bot");
  assert.equal(waOrderLink({ shopId: ID, shopName: "Ravi", shopPhone: "", botNumber: "123" }), "", "bot number too short");
});

test("auto-reply fits WhatsApp Business limits and holds the link", () => {
  const long = autoReplyText(`https://paytoken-app.vercel.app/s/${ID}?via=wa`);
  assert.ok(long.length <= 139, `away message is ${long.length} characters`);
  assert.match(long, /via=wa/);
  assert.match(botReply("Ravi Tea", "https://x/ravi-tea?via=wa"), /Ravi Tea[\s\S]*ravi-tea\?via=wa/);
});

test("WhatsApp ordering is a plan feature and lets customers pick a pickup time", () => {
  assert.ok(FEATURE_KEYS.includes("wa_order"));
  assert.equal(canPickTime({ features: ["wa_order"] }), true);
  assert.equal(canPickTime({ features: ["schedule"] }), true);
  assert.equal(canPickTime({ features: ["print"] }), false);
  assert.equal(hasFeature({ features: ["print"] }, "wa_order"), false);
});
