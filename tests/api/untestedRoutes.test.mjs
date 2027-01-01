// Routes that had no test before: UPI app links, ready alert, cash-count alert, home-screen manifest,
// push key, team counts / usage, version, Sentry check, PhonePe webhook and the health check.
import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { db, resetDb, fakeUsers, fakeRpc, missingCols } from "./fakeDb.mjs";

process.env.SUPABASE_SERVICE_ROLE_KEY = "test-service-key-1234567890";
process.env.PLATFORM_ADMIN_IDS = "admin-id-1";
process.env.NEXT_PUBLIC_SITE_URL = "https://paytoken.test";
const upi = await import("../../app/api/orders/[orderId]/upi/route.js");
const ready = await import("../../app/api/shops/[shopId]/orders/[orderId]/ready-alert/route.js");
const cash = await import("../../app/api/shops/[shopId]/cash-alert/route.js");
const manifest = await import("../../app/api/shops/[shopId]/manifest/route.js");
const pushKey = await import("../../app/api/push/key/route.js");
const counts = await import("../../app/api/admin/counts/route.js");
const usage = await import("../../app/api/admin/usage/route.js");
const version = await import("../../app/api/version/route.js");
const sentry = await import("../../app/api/sentry-check/route.js");
const phonepe = await import("../../app/api/phonepe/webhook/route.js");
const health = await import("../../app/api/health/route.js");

const SHOP = "11111111-2222-4333-8444-555555555555";
const ORDER = "aaaaaaaa-2222-4333-8444-555555555555";
const realFetch = globalThis.fetch;
beforeEach(() => {
  resetDb();
  db.app_secrets = []; db.cash_tallies = []; db.help_requests = []; db.leads = [];
  globalThis.upiLinksFail = false;
  fakeUsers["owner-token"] = { id: "owner-1", email: "ravi@example.com" };
  fakeUsers["admin-token"] = { id: "admin-id-1", email: "team@paytoken.test" };
  fakeUsers["stranger-token"] = { id: "x-1", email: "x@example.com" };
  db.shops.push({ id: SHOP, name: "Ravi Tea Point Madhapur", owner_id: "owner-1", payment_mode: "cashfree", features: [] });
  db.orders.push({ id: ORDER, shop_id: SHOP, token: 7, access_code: "secret-code-123", status: "awaiting_payment", payment_mode: "cashfree", amount: 30 });
});
const call = async (mod, method, url, { token, body, params = {}, headers = {} } = {}) => {
  const init = { method, headers: { "content-type": "application/json", ...(token ? { authorization: `Bearer ${token}` } : {}), ...headers } };
  if (body !== undefined) init.body = typeof body === "string" ? body : JSON.stringify(body);
  const res = await mod[method](new Request(`https://paytoken.test${url}`, init), { params: Promise.resolve(params) });
  const text = await res.text();
  let json = null; try { json = JSON.parse(text); } catch {}
  return { status: res.status, json, text, headers: res.headers };
};

test("UPI app links: only for this order's own code, only while unpaid, and a clean fallback", async () => {
  const p = { params: { orderId: ORDER } };
  assert.equal((await call(upi, "POST", `/api/orders/${ORDER}/upi`, { ...p, body: { code: "secret-code-123" } })).status, 400, "no session");
  assert.equal((await call(upi, "POST", "/api/orders/nope/upi", { params: { orderId: "nope" }, body: { code: "x", sessionId: "s" } })).status, 400);
  assert.equal((await call(upi, "POST", `/api/orders/${ORDER}/upi`, { ...p, body: { code: "x".repeat(65), sessionId: "s" } })).status, 400, "code too long");
  assert.equal((await call(upi, "POST", `/api/orders/${ORDER}/upi`, { ...p, body: { code: "wrong", sessionId: "s" } })).status, 404, "wrong code");
  const ok = await call(upi, "POST", `/api/orders/${ORDER}/upi`, { ...p, body: { code: "secret-code-123", sessionId: "sess_1" } });
  assert.equal(ok.status, 200);
  assert.match(ok.json.links.gpay, /sess_1/);
  assert.equal(ok.headers.get("cache-control"), "no-store");
  globalThis.upiLinksFail = true;
  assert.equal((await call(upi, "POST", `/api/orders/${ORDER}/upi`, { ...p, body: { code: "secret-code-123", sessionId: "s" } })).status, 502, "Cashfree down: page falls back to checkout");
  db.orders[0].status = "paid";
  assert.equal((await call(upi, "POST", `/api/orders/${ORDER}/upi`, { ...p, body: { code: "secret-code-123", sessionId: "s" } })).status, 409, "already paid");
  db.orders[0].status = "awaiting_payment"; db.orders[0].payment_mode = "cash";
  assert.equal((await call(upi, "POST", `/api/orders/${ORDER}/upi`, { ...p, body: { code: "secret-code-123", sessionId: "s" } })).status, 409, "not a Cashfree order");
});

test("ready alert: shop members only, only for paid orders that are ready", async () => {
  const p = { params: { shopId: SHOP, orderId: ORDER } };
  const url = `/api/shops/${SHOP}/orders/${ORDER}/ready-alert`;
  assert.equal((await call(ready, "POST", url, p)).status, 401);
  assert.equal((await call(ready, "POST", url, { ...p, token: "stranger-token" })).status, 401);
  assert.equal((await call(ready, "POST", "/x", { params: { shopId: "bad", orderId: ORDER } })).status, 400);
  assert.deepEqual((await call(ready, "POST", url, { ...p, token: "owner-token" })).json, { ok: false }, "not ready yet");
  Object.assign(db.orders[0], { status: "paid", ready_at: new Date().toISOString() });
  const r = await call(ready, "POST", url, { ...p, token: "owner-token" });
  assert.equal(r.json.ok, true);
  assert.equal(r.json.sent, "none", "no alert address saved: nothing sent, no error");
});

test("cash-count alert: members only, only the tally made in the last 10 minutes", async () => {
  const p = { params: { shopId: SHOP } };
  const url = `/api/shops/${SHOP}/cash-alert`;
  assert.equal((await call(cash, "POST", url, p)).status, 401);
  assert.deepEqual((await call(cash, "POST", url, { ...p, token: "owner-token" })).json, { ok: false }, "no tally");
  db.cash_tallies.push({ id: "t1", shop_id: SHOP, opening: 500, counted: 300, expected_sales: 400, difference: -600, created_at: new Date(Date.now() - 20 * 60000).toISOString() });
  assert.deepEqual((await call(cash, "POST", url, { ...p, token: "owner-token" })).json, { ok: false }, "tally too old");
  db.cash_tallies.length = 0; // (the test database doesn't sort; the real one gives the newest first)
  db.cash_tallies.push({ id: "t2", shop_id: SHOP, opening: 500, counted: 300, expected_sales: 400, difference: -600, created_at: new Date().toISOString() });
  const r = await call(cash, "POST", url, { ...p, token: "owner-token" });
  assert.equal(r.json.ok, true);
  assert.equal(typeof r.json.sent, "boolean");
});

test("home-screen manifest: real shop only, short name, opens the shop", async () => {
  assert.equal((await call(manifest, "GET", "/x", { params: { shopId: "bad" } })).status, 404);
  assert.equal((await call(manifest, "GET", "/x", { params: { shopId: "99999999-2222-4333-8444-555555555555" } })).status, 404);
  const r = await call(manifest, "GET", "/x", { params: { shopId: SHOP } });
  assert.equal(r.status, 200);
  assert.equal(r.json.name, "Ravi Tea Point Madhapur");
  assert.ok(r.json.short_name.length <= 12);
  assert.equal(r.json.start_url, `/s/${SHOP}?home=1`);
  assert.equal(r.json.display, "standalone");
  assert.match(r.headers.get("content-type"), /manifest\+json/);
});

test("push key: same public key every time (made once, stored server-side)", async () => {
  const a = await call(pushKey, "GET", "/api/push/key");
  const b = await call(pushKey, "GET", "/api/push/key");
  if (a.status === 503) return; // database update 042 not run: refuses cleanly
  assert.equal(a.status, 200);
  assert.ok(a.json.key.length > 40);
  assert.equal(a.json.key, b.json.key);
  assert.ok(!JSON.stringify(a.json).includes("privateKey"), "private key never leaves the server");
});

test("team counts and storage use: team only; counts open help and new leads", async () => {
  assert.equal((await call(counts, "GET", "/x", { token: "owner-token" })).status, 403);
  db.help_requests.push({ id: 1, status: "open" }, { id: 2, status: "solved" });
  db.leads.push({ id: 1, status: "new" }, { id: 2, status: "new" }, { id: 3, status: "won" });
  assert.deepEqual((await call(counts, "GET", "/x", { token: "admin-token" })).json, { help: 1, leads: 2 });
  assert.equal((await call(usage, "GET", "/x", { token: "owner-token" })).status, 403);
  const missing = await call(usage, "GET", "/x", { token: "admin-token" });
  assert.equal(missing.status, 503);
  assert.match(missing.json.error, /storage use/i);
  fakeRpc.system_usage = async () => ({ data: { db_bytes: 50 * 1024 * 1024, tables: [] }, error: null });
  assert.equal((await call(usage, "GET", "/x", { token: "admin-token" })).status, 200);
  delete fakeRpc.system_usage;
});

test("version, Sentry check and PhonePe webhook refuse what they should", async () => {
  delete process.env.VERCEL_GIT_COMMIT_SHA;
  assert.deepEqual((await call(version, "GET", "/api/version")).json, { v: "dev" });
  assert.equal((await call(sentry, "GET", "/api/sentry-check?code=abc")).status, 404, "no deploy code: refused");
  assert.equal((await call(phonepe, "POST", "/api/phonepe/webhook", { body: { payload: {} } })).status, 401, "unsigned PhonePe call refused");
});

test("health check: reports pages and tables, warns (doesn't fail) when database updates aren't run", async () => {
  const words = "Paytoken ₹ Sign in Everything your counter needs Why Paytoken Roadmap About Paytoken Contact us Refer Privacy policy Terms of service refund Shop service agreement <urlset";
  globalThis.fetch = async (url) => (String(url).includes("/menu") ? new Response(JSON.stringify({ items: [{ id: 1 }] }), { status: 200 }) : new Response(words, { status: 200 }));
  try {
    const ok = await call(health, "GET", "/api/health");
    assert.equal(ok.json.ok, true, JSON.stringify(ok.json.failed));
    assert.ok(!ok.json.warnings.some((w) => /Database updates/.test(w)), "all updates present");
    missingCols.add("ready_by"); missingCols.add("wa_special");
    const warn = await call(health, "GET", "/api/health");
    assert.equal(warn.json.ok, true, "a missing update is a warning, not 'site down'");
    const w = warn.json.warnings.find((x) => /Database updates not run/.test(x));
    assert.match(w, /049 today's special/);
    assert.match(w, /050 staff performance/);
  } finally { globalThis.fetch = realFetch; }
});

const reports = await import("../../app/api/admin/reports/route.js");
const scriptCheck = await import("../../app/api/admin/script-check/route.js");
test("team reports and email/script check: team only, clear answers when not set up", async () => {
  assert.equal((await call(reports, "POST", "/api/admin/reports", { token: "owner-token", body: { run: "payments" } })).status, 403);
  assert.equal((await call(reports, "POST", "/api/admin/reports", { token: "admin-token", body: { run: "rm -rf" } })).status, 400, "unknown job refused");
  const r = await call(reports, "POST", "/api/admin/reports", { token: "admin-token", body: { run: "payments" } });
  assert.equal(r.status, 200);
  assert.match(r.json.why, /Checked \d+ waiting payment/);
  assert.equal((await call(scriptCheck, "GET", "/api/admin/script-check", { token: "owner-token" })).status, 403);
  const url0 = process.env.GOOGLE_SCRIPT_URL; delete process.env.GOOGLE_SCRIPT_URL;
  const s = await call(scriptCheck, "GET", "/api/admin/script-check", { token: "admin-token" });
  assert.equal(s.json.ok, false);
  assert.match(s.json.why, /GOOGLE_SCRIPT_URL is missing/);
  if (url0) process.env.GOOGLE_SCRIPT_URL = url0;
});

test("UPI app links refused as 'S2S not enabled': remembered, later customers skip straight to Cashfree's page", async () => {
  const p = { params: { orderId: ORDER } };
  db.shop_gateways.push({ shop_id: SHOP, status: "ok", issue: "", detail: "" });
  globalThis.upiLinksFail = "s2s";
  assert.equal((await call(upi, "POST", `/api/orders/${ORDER}/upi`, { ...p, body: { code: "secret-code-123", sessionId: "s" } })).status, 502);
  assert.equal(db.shop_gateways[0].detail, "s2s_off");
  assert.equal(db.shop_gateways[0].status, "ok", "never switches payments off");
  globalThis.upiLinksFail = false; // even if Cashfree would answer now, the known-off shop is not asked (saves time)
  assert.equal((await call(upi, "POST", `/api/orders/${ORDER}/upi`, { ...p, body: { code: "secret-code-123", sessionId: "s" } })).status, 502);
});
