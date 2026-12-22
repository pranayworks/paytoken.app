// Payment watch + backup + morning report.
import { test, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import { gunzipSync } from "node:zlib";
import { db, resetDb } from "./fakeDb.mjs";

process.env.SUPABASE_SERVICE_ROLE_KEY = "test-service-key-1234567890";
const { supabaseAdmin } = await import("@/lib/supabaseAdmin");
const client = () => supabaseAdmin();
const { paymentWatch } = await import("../../lib/watch.js");
const { buildBackup } = await import("../../lib/backup.js");
const { morningData, morningHtml } = await import("../../lib/morning.js");
const SHOP = "77777777-8888-4999-8aaa-bbbbbbbbbbbb";
const realFetch = globalThis.fetch;
let cf; // what fake Cashfree says for each order id (the test loader's fake Cashfree reads globalThis.cashfreeStatus)
const ago = (min) => new Date(Date.now() - min * 60000).toISOString();
beforeEach(() => {
  resetDb(); cf = globalThis.cashfreeStatus = {};
  process.env.CASHFREE_CLIENT_ID = "cf-id"; process.env.CASHFREE_CLIENT_SECRET = "cf-secret-xyz";
  db.shops.push({ id: SHOP, name: "Ravi Tea", area: "Ameerpet", owner_id: "o1", suspended: false, payment_mode: "cashfree", created_at: ago(60 * 24 * 10), paid_until: null, admin_note: "" });
  globalThis.fetch = async (url) => {
    const m = /\/orders\/([^/?]+)/.exec(String(url));
    const id = m && Object.keys(cf).find((k) => m[1].includes(k.replace(/-/g, "")) || m[1].includes(k));
    if (!id) return new Response("{}", { status: 404 });
    return Response.json({ order_status: cf[id].status, order_amount: cf[id].amount, cf_order_id: 555 });
  };
});
afterEach(() => { globalThis.fetch = realFetch; });
const order = (id, min, amount = 30, status = "awaiting_payment") => db.orders.push({ id, shop_id: SHOP, status, payment_mode: "cashfree", amount, items: [], created_at: ago(min) });

test("an order Cashfree says is PAID, but never confirmed, is confirmed now and gets its token", async () => {
  order("11111111-0000-4000-8000-000000000001", 20);
  cf["11111111-0000-4000-8000-000000000001"] = { status: "PAID", amount: 30 };
  const r = await paymentWatch(client());
  assert.equal(r.fixed.length, 1, JSON.stringify(r));
  assert.equal(db.orders[0].status, "paid");
  assert.ok(db.orders[0].token);
});

test("unpaid, too new (under 5 min), too old (over 3 h) or wrong-amount orders are left alone", async () => {
  order("22222222-0000-4000-8000-000000000001", 20); cf["22222222-0000-4000-8000-000000000001"] = { status: "ACTIVE", amount: 30 };
  order("22222222-0000-4000-8000-000000000002", 2); cf["22222222-0000-4000-8000-000000000002"] = { status: "PAID", amount: 30 };
  order("22222222-0000-4000-8000-000000000003", 300); cf["22222222-0000-4000-8000-000000000003"] = { status: "PAID", amount: 30 };
  order("22222222-0000-4000-8000-000000000004", 20, 30); cf["22222222-0000-4000-8000-000000000004"] = { status: "PAID", amount: 3 };
  const r = await paymentWatch(client());
  assert.equal(r.fixed.length, 0);
  assert.equal(r.wrong.length, 1, "wrong amount is reported, not confirmed");
  assert.ok(db.orders.every((o) => o.status === "awaiting_payment"));
});

test("backup has every table's rows and no shop payment keys", async () => {
  order("33333333-0000-4000-8000-000000000001", 10, 30, "paid");
  db.shop_gateways = [{ shop_id: SHOP, client_id: "SECRET_ID", secret_box: "SECRET_BOX" }];
  const b = await buildBackup(client());
  const j = JSON.parse(gunzipSync(b.file).toString());
  assert.equal(j.tables.shops.length, 1);
  assert.equal(j.tables.orders.length, 1);
  assert.ok(!JSON.stringify(j).includes("SECRET_BOX") && !("shop_gateways" in j.tables));
});

test("morning report: yesterday's orders and money, and shops with no orders", async () => {
  const yStart = (() => { const d = new Date(Date.now() + 5.5 * 3600000); d.setUTCHours(0, 0, 0, 0); return new Date(d.getTime() - 86400000 - 5.5 * 3600000); })();
  const quiet = "99999999-8888-4999-8aaa-bbbbbbbbbbbb";
  db.shops.push({ id: quiet, name: "Quiet Juice", area: "", owner_id: "o2", suspended: false, payment_mode: "test", created_at: ago(60 * 24 * 10), admin_note: "" });
  db.orders.push({ id: "44444444-0000-4000-8000-000000000001", shop_id: SHOP, status: "handed_over", payment_mode: "cashfree", amount: 40, created_at: new Date(yStart.getTime() + 3 * 3600000).toISOString() });
  db.orders.push({ id: "44444444-0000-4000-8000-000000000002", shop_id: SHOP, status: "paid", payment_mode: "cash", amount: 20, created_at: new Date(yStart.getTime() + 4 * 3600000).toISOString() });
  db.leads = []; db.help_requests = []; db.shop_gateways = [];
  const d = await morningData(client());
  assert.equal(d.totalOrders, 2);
  assert.equal(d.totalAmt, 60);
  assert.deepEqual(d.quiet.map((s) => s.name), ["Quiet Juice"]);
  const html = morningHtml(d);
  assert.match(html, /Ravi Tea<\/b>: 2 orders · ₹60 \(cash ₹20\)/);
  assert.match(html, /Quiet Juice/);
});
