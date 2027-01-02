// The shop owner hears when their online payments stop or start again (phones, WhatsApp, email).
import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { db, resetDb } from "./fakeDb.mjs";

process.env.SUPABASE_SERVICE_ROLE_KEY = "test-service-key-1234567890";
const { ownerPaymentsAlert, ownerAlertFor } = await import("../../lib/ownerAlerts.js");
const { supabaseAdmin } = await import("@/lib/supabaseAdmin");
const SHOP = "11111111-2222-4333-8444-555555555555";
beforeEach(() => {
  resetDb();
  db.shops.push({ id: SHOP, name: "Ravi Tea", owner_id: "owner-1", features: [] });
  db.staff_push_subs = [{ id: "p1", shop_id: SHOP, sub: { endpoint: "https://fcm.googleapis.com/x", keys: { p256dh: "k", auth: "a" } }, fails: 0 }];
  globalThis.webPush = { ok: true }; globalThis.webPushSent = [];
});

test("payments stop (account hold): owner and staff phones get what happened and what to do", async () => {
  const r = await ownerPaymentsAlert(supabaseAdmin(), SHOP, "Ravi Tea", "down", "account");
  assert.equal(r.push, 1);
  const p = globalThis.webPushSent[0].payload;
  assert.match(p.title, /Online payments stopped at Ravi Tea/);
  assert.match(p.body, /cash at the counter/);
  assert.match(p.url, /settings#online-payments/);
});

test("a short Cashfree hiccup doesn't alarm the owner; 'working again' does reach them", async () => {
  assert.equal(ownerAlertFor("cashfree"), null);
  const r = await ownerPaymentsAlert(supabaseAdmin(), SHOP, "Ravi Tea", "down", "cashfree");
  assert.equal(r.push, 0);
  assert.equal(globalThis.webPushSent.length, 0);
  const up = await ownerPaymentsAlert(supabaseAdmin(), SHOP, "Ravi Tea", "up");
  assert.equal(up.push, 1);
  assert.match(globalThis.webPushSent[0].payload.title, /working again/);
});
