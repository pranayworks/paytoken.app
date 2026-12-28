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
  assert.equal(menuLink("https://p.test", { id: ID, slug: null }), "https://p.test/m/abcd1234", "no short name: short code link");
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
  assert.equal(autoReplyText(menuLink("https://paytoken-app.vercel.app", { id: ID })).split("\n")[0], "Order here 👉 https://paytoken-app.vercel.app/m/abcd1234");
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

import { specialLink, parseSpecials, specialText, quickReplies, mapsLinkFor, MAX_SPECIALS } from "../lib/waOrder.js";
const I1 = "11111111-2222-4333-8444-555555555555", I2 = "21111111-2222-4333-8444-555555555555", I3 = "31111111-2222-4333-8444-555555555555", I4 = "41111111-2222-4333-8444-555555555555";

test("today's special link carries at most 3 real item ids, and reads back the same", () => {
  const l = specialLink("https://p.test", { id: ID, slug: "ravi-tea" }, [I1, "x'; drop", I2, I3, I4]);
  assert.equal(l, `https://p.test/ravi-tea?via=wa&sp=${I1},${I2},${I3}`);
  assert.deepEqual(parseSpecials(new URL(l).searchParams.get("sp")), [I1, I2, I3]);
  assert.equal(specialLink("https://p.test", { id: ID }, []), "https://p.test/m/abcd1234", "no items: plain menu link");
  assert.equal(specialLink("https://p.test", { id: ID }, [I1]), `https://p.test/m/abcd1234?sp=${I1}`, "code link + special uses ?");
  assert.deepEqual(parseSpecials("<script>," + I1), [I1]);
  assert.deepEqual(parseSpecials(null), []);
  assert.equal(MAX_SPECIALS, 3);
});

test("today's special message in each language lists items, note and link", () => {
  const items = [{ name: "Ginger tea", price: 15 }, { name: "Samosa", price: 12.5 }];
  const en = specialText({ shopName: "Ravi Tea", items, note: "  Hot from\n4 pm ", link: "L1" });
  assert.match(en, /Today's special at Ravi Tea/);
  assert.match(en, /• Ginger tea – ₹15\n• Samosa – ₹12\.50/);
  assert.match(en, /Hot from 4 pm/);
  assert.ok(en.endsWith("L1"));
  assert.match(specialText({ shopName: "R", items, link: "L", lang: "te" }), /ఈరోజు R స్పెషల్/);
  assert.match(specialText({ shopName: "R", items, link: "L", lang: "hi" }), /आज R का स्पेशल/);
  assert.match(specialText({ shopName: "R", items, link: "L", lang: "xx" }), /Today's special/, "unknown language falls back to English");
  assert.ok(!specialText({ shopName: "R", items, link: "L" }).includes("\n\n\n"), "no empty gaps without a note");
});

test("quick replies: menu, hours, ready, delay; location only when the shop has a map pin", () => {
  const withPin = quickReplies({ link: "L", hoursLine: "6:00 am – 10:00 pm", mapsLink: mapsLinkFor({ geo_lat: 17.44, geo_lng: 78.38 }) });
  assert.deepEqual(withPin.map((r) => r.key), ["menu", "hours", "where", "ready", "late"]);
  assert.match(withPin.find((r) => r.key === "where").text, /maps\.google\.com\/\?q=17\.44,78\.38/);
  assert.match(withPin.find((r) => r.key === "menu").text, /L/);
  const noPin = quickReplies({ link: "L", hoursLine: "Open all day", mapsLink: mapsLinkFor({ geo_lat: null, geo_lng: null }) });
  assert.deepEqual(noPin.map((r) => r.key), ["menu", "hours", "ready", "late"]);
  assert.equal(mapsLinkFor({}), "");
});
