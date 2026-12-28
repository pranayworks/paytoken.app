// "Need anything?" on WhatsApp orders: spoon, tissue, pack well, extra plate + a short note for the staff.
import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { db, resetDb, missingCols } from "./fakeDb.mjs";
import { cleanRequests, cleanRequestNote, requestsText } from "../../lib/requests.js";

process.env.SUPABASE_SERVICE_ROLE_KEY = "test-service-key-1234567890";
process.env.NEXT_PUBLIC_SITE_URL = "https://example.test";

const orders = await import("../../app/api/orders/route.js");
const status = await import("../../app/api/orders/[orderId]/route.js");
const SHOP = "aaaaaaaa-0000-4000-8000-000000000011";
let ip = 40;

beforeEach(() => {
  resetDb();
  db.shops.push({ id: SHOP, name: "Ravi Tea", area: "", payment_mode: "test", accepting_orders: true, allow_cash: true, table_count: 5, features: ["tables", "wa_order", "schedule"] });
  db.menu_items.push({ id: "tea", shop_id: SHOP, name: "Tea", category: "Tea", price: 12, available: true, counter_only: false });
  ip += 1;
});
async function call(mod, method, url, body, params = {}) {
  const init = { method, headers: { "content-type": "application/json", "x-forwarded-for": `10.4.0.${ip}`, "user-agent": "test" } };
  if (body !== undefined) init.body = JSON.stringify(body);
  const res = await mod[method](new Request(`https://example.test${url}`, init), { params: Promise.resolve(params) });
  return { status: res.status, json: await res.json() };
}
const place = (b) => call(orders, "POST", "/api/orders", { shopId: SHOP, lines: [{ itemId: "tea", qty: 1 }], ...b });

test("cleanRequests keeps known codes once, in a fixed order", () => {
  assert.deepEqual(cleanRequests(["plate", "spoon", "spoon", "knife", 5, null]), ["spoon", "plate"]);
  assert.deepEqual(cleanRequests("spoon"), []);
  assert.deepEqual(cleanRequests(undefined), []);
});

test("cleanRequestNote strips links, tags, line breaks and caps at 60 characters", () => {
  assert.equal(cleanRequestNote("  2 spoons\nno straw  "), "2 spoons no straw");
  assert.equal(cleanRequestNote("see https://bad.example/x and www.spam.in ok"), "see and ok");
  assert.equal(cleanRequestNote("<b>hi</b>"), "b hi /b");
  assert.equal([...cleanRequestNote("స్పూన్".repeat(20))].length, 60);
  assert.equal(cleanRequestNote(42), "");
  assert.equal(cleanRequestNote("\u202e\u200b  "), "");
});

test("requestsText builds the kitchen line", () => {
  assert.equal(requestsText(["tissue", "spoon"], "no straw"), "🥄 Spoon · 🧻 Tissue · ✏️ no straw");
  assert.equal(requestsText([], ""), "");
});

test("order saves the extras and the token page shows them", async () => {
  const r = await place({ pay: "upi", requests: ["tissue", "spoon", "bad"], requestNote: " 2 spoons please " });
  assert.equal(r.status, 200, JSON.stringify(r.json));
  const row = db.orders.find((o) => o.id === r.json.orderId);
  assert.deepEqual(row.requests, ["spoon", "tissue"]);
  assert.equal(row.request_note, "2 spoons please");
  const s = await call(status, "GET", `/api/orders/${row.id}?c=${encodeURIComponent(r.json.code)}`, undefined, { orderId: row.id });
  assert.deepEqual(s.json.requests, ["spoon", "tissue"]);
  assert.equal(s.json.requestNote, "2 spoons please");
});

test("cash order keeps the extras too", async () => {
  const r = await place({ pay: "cash", requests: ["pack"] });
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.deepEqual(db.orders.find((o) => o.id === r.json.orderId).requests, ["pack"]);
});

test("no extras: nothing extra is stored, token page gets empty values", async () => {
  const r = await place({ pay: "upi" });
  const row = db.orders.find((o) => o.id === r.json.orderId);
  assert.equal(row.requests, undefined);
  assert.equal(row.request_note, undefined);
  const s = await call(status, "GET", `/api/orders/${row.id}?c=${encodeURIComponent(r.json.code)}`, undefined, { orderId: row.id });
  assert.deepEqual(s.json.requests, []);
  assert.equal(s.json.requestNote, "");
});

test("junk requests can't break an order", async () => {
  for (const requests of ["spoon", { a: 1 }, Array(50).fill("spoon"), null]) {
    const r = await place({ pay: "upi", requests, requestNote: { x: 1 } });
    assert.equal(r.status, 200, JSON.stringify(r.json));
  }
});

test("table orders ignore extras", async () => {
  const r = await place({ pay: "upi", table: 2, requests: ["spoon"], requestNote: "hi" });
  assert.equal(r.status, 200, JSON.stringify(r.json));
  const row = db.orders.find((o) => o.id === r.json.orderId);
  assert.equal(row.requests, undefined);
  assert.equal(row.request_note, undefined);
});

test("database without update 051: order still goes through, extras dropped", async () => {
  missingCols.add("requests"); missingCols.add("request_note");
  try {
    const r = await place({ pay: "upi", requests: ["spoon"], requestNote: "hi" });
    assert.equal(r.status, 200, JSON.stringify(r.json));
    const s = await call(status, "GET", `/api/orders/${r.json.orderId}?c=${encodeURIComponent(r.json.code)}`, undefined, { orderId: r.json.orderId });
    assert.equal(s.status, 200);
    assert.deepEqual(s.json.requests, []);
  } finally { missingCols.clear(); }
});
