// Help button: anyone can send a problem; it's saved, emailed to the team, limited per device; only the team reads it.
import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { db, resetDb, fakeUsers } from "./fakeDb.mjs";

process.env.SUPABASE_SERVICE_ROLE_KEY = "test-service-key-1234567890";
process.env.PLATFORM_ADMIN_IDS = "admin-id-1";
const route = await import("../../app/api/help/route.js");
const SHOP = "12121212-3434-4565-8787-909090909090";
let ip = 0;
beforeEach(() => {
  resetDb(); db.help_requests = []; ip += 1;
  fakeUsers["owner-token"] = { id: "owner-1", email: "ravi@example.com" };
  fakeUsers["admin-token"] = { id: "admin-id-1", email: "team@example.com" };
  db.shops.push({ id: SHOP, name: "Ravi Tea", owner_id: "owner-1", owner_phone: "9876543210" });
});
const res = async (r) => ({ status: r.status, json: await r.json() });
const send = (body, token) => route.POST(new Request("https://x.test/api/help", { method: "POST", headers: { "content-type": "application/json", "x-forwarded-for": `10.1.1.${ip}`, ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: JSON.stringify(body) })).then(res);
const list = (token = "admin-token") => route.GET(new Request("https://x.test/api/help?status=open", { headers: { authorization: `Bearer ${token}` } })).then(res);

test("a customer sends a problem from the shop's menu: saved with the shop, topic and mobile", async () => {
  const r = await send({ who: "customer", shopId: SHOP, topic: "payment", message: "Paid ₹30 but no token", name: "Kiran", phone: "+91 91234 56789", page: `/s/${SHOP}` });
  assert.equal(r.status, 200, JSON.stringify(r.json));
  const h = db.help_requests[0];
  assert.equal(h.who, "customer"); assert.equal(h.shop_id, SHOP); assert.equal(h.topic, "payment"); assert.equal(h.phone, "9123456789"); assert.equal(h.status, "open");
});

test("a signed-in owner is recognised as the shop owner, with their email", async () => {
  await send({ who: "visitor", shopId: SHOP, topic: "printer", message: "Printer not printing KOT" }, "owner-token");
  assert.equal(db.help_requests[0].who, "owner");
  assert.equal(db.help_requests[0].email, "ravi@example.com");
});

test("empty messages, bots and floods are refused; unknown topics become 'other'", async () => {
  assert.equal((await send({ message: "hi" })).status, 400);
  assert.equal((await send({ message: "spam spam spam", website: "x" })).status, 200);
  assert.equal(db.help_requests.length, 0, "honeypot not saved");
  await send({ message: "something broke", topic: "<script>" });
  assert.equal(db.help_requests[0].topic, "other");
  for (let i = 0; i < 4; i++) await send({ message: `problem number ${i}` });
  assert.equal((await send({ message: "one more problem" })).status, 429);
  assert.equal(db.help_requests.length, 5);
});

test("only the team can read and close requests", async () => {
  await send({ message: "Need help with menu", topic: "menu" });
  assert.equal((await list("owner-token")).status, 403);
  const l = await list();
  assert.equal(l.json.requests.length, 1);
  assert.equal(l.json.requests[0].topic_label, "Menu or prices");
  const p = await route.PATCH(new Request("https://x.test/api/help", { method: "PATCH", headers: { "content-type": "application/json", authorization: "Bearer admin-token" }, body: JSON.stringify({ id: db.help_requests[0].id, status: "solved" }) }));
  assert.equal(p.status, 200);
  assert.equal(db.help_requests[0].status, "solved");
  assert.equal((await list()).json.requests.length, 0);
});
