// WhatsApp alerts to the owner: only when turned on, only on plans with WhatsApp, to the right number, one line.
import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { db, resetDb } from "./fakeDb.mjs";

process.env.SUPABASE_SERVICE_ROLE_KEY = "test-service-key-1234567890";
process.env.WHATSAPP_TOKEN = "wa-token";
process.env.WHATSAPP_PHONE_NUMBER_ID = "123";
const { ownerWhatsApp } = await import("../../lib/ownerWa.js");
const { supabaseAdmin } = await import("./fakeDb.mjs");
const sent = [];
const realFetch = globalThis.fetch;
beforeEach(() => {
  resetDb(); sent.length = 0;
  globalThis.fetch = async (url, opt) => {
    if (String(url).includes("graph.facebook.com")) { sent.push(JSON.parse(opt.body)); return new Response("{}", { status: 200 }); }
    return realFetch(url, opt);
  };
  db.shops.push({ id: "s1", name: "Ravi Tea", owner_phone: "9876543210", summary_phone: "", wa_alerts: true, features: ["wa_summary"] });
});

test("sends one template message with the shop name and the alert on one line", async () => {
  const r = await ownerWhatsApp(db_(), "s1", "📦 Low stock:\n Samosa   finished");
  assert.equal(r.sent, true);
  assert.equal(sent.length, 1);
  assert.equal(sent[0].to, "919876543210");
  assert.equal(sent[0].template.name, "paytoken_owner_alert");
  assert.deepEqual(sent[0].template.components[0].parameters.map((p) => p.text), ["Ravi Tea", "📦 Low stock: Samosa finished"]);
});
test("goes to the daily-summary number when there is one", async () => {
  db.shops[0].summary_phone = "9000000001";
  await ownerWhatsApp(db_(), "s1", "x");
  assert.equal(sent[0].to, "919000000001");
});
test("nothing is sent when alerts are off, the plan has no WhatsApp, or there is no number", async () => {
  db.shops[0].wa_alerts = false;
  assert.equal((await ownerWhatsApp(db_(), "s1", "x")).error, "off");
  db.shops[0].wa_alerts = true; db.shops[0].features = [];
  assert.equal((await ownerWhatsApp(db_(), "s1", "x")).error, "plan");
  db.shops[0].features = ["wa_summary"]; db.shops[0].owner_phone = "";
  assert.equal((await ownerWhatsApp(db_(), "s1", "x")).error, "no number");
  assert.equal(sent.length, 0);
});
test("before database update 061 nothing breaks", async () => {
  const { missingCols } = await import("./fakeDb.mjs");
  missingCols.add("wa_alerts");
  const r = await ownerWhatsApp(db_(), "s1", "x");
  assert.equal(r.sent, false);
  assert.equal(sent.length, 0);
});
function db_() { return supabaseAdmin(); }
