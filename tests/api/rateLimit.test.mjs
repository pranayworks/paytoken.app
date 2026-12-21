// Sensitive actions are rate limited by the database counter (rate_hit): over the limit = 429, nothing done.
import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { db, resetDb, fakeRpc, fakeUsers } from "./fakeDb.mjs";

process.env.SUPABASE_SERVICE_ROLE_KEY = "test-service-key-1234567890";
process.env.PLATFORM_ADMIN_IDS = "admin-id-1";
const purge = await import("../../app/api/admin/purge/route.js");
const gateway = await import("../../app/api/shops/[shopId]/gateway/route.js");
const SHOP = "99999999-aaaa-4bbb-8ccc-000000000001";
const hits = {};
beforeEach(() => {
  resetDb();
  for (const k of Object.keys(hits)) delete hits[k];
  // Same rule as the database function: count per key, allowed while count <= max.
  fakeRpc.rate_hit = ({ p_key, p_max }) => { hits[p_key] = (hits[p_key] || 0) + 1; return { data: hits[p_key] <= p_max, error: null }; };
  fakeUsers["admin-token"] = { id: "admin-id-1" };
  fakeUsers["owner-token"] = { id: "owner-1" };
  db.shops.push({ id: SHOP, name: "Ravi Tea", owner_id: "owner-1", payment_mode: "test" });
});

test("deleting shop data: at most 10 tries an hour, then 429 (even for the admin)", async () => {
  const send = () => purge.POST(new Request("https://x.test/api/admin/purge", { method: "POST", headers: { "content-type": "application/json", authorization: "Bearer admin-token", "x-forwarded-for": "1.2.3.4" }, body: JSON.stringify({ shopId: SHOP, confirm: "wrong name" }) }));
  for (let i = 0; i < 10; i++) assert.notEqual((await send()).status, 429);
  const r = await send();
  assert.equal(r.status, 429);
  assert.equal((await r.json()).code, "tooMany");
  assert.equal(db.shops[0].name, "Ravi Tea", "nothing deleted");
});

test("guessing Cashfree keys is slowed down: 10 tries per 10 minutes", async () => {
  const send = () => gateway.POST(new Request(`https://x.test/api/shops/${SHOP}/gateway`, { method: "POST", headers: { "content-type": "application/json", authorization: "Bearer owner-token", "x-forwarded-for": "5.6.7.8" }, body: JSON.stringify({ action: "save", clientId: "CF1234567", clientSecret: "guess-guess-guess" }) }), { params: Promise.resolve({ shopId: SHOP }) });
  for (let i = 0; i < 10; i++) assert.notEqual((await send()).status, 429);
  assert.equal((await send()).status, 429);
});

test("before the database update the limiter lets everything through (site never breaks)", async () => {
  fakeRpc.rate_hit = () => ({ data: null, error: { message: "function rate_hit does not exist" } });
  const r = await purge.POST(new Request("https://x.test/api/admin/purge", { method: "POST", headers: { "content-type": "application/json", authorization: "Bearer admin-token" }, body: JSON.stringify({ shopId: SHOP, confirm: "x" }) }));
  assert.notEqual(r.status, 429);
});
