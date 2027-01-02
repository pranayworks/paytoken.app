// Food courts: one QR for many shops. Team sets them up; the public court page lists shops; an order placed from
// the court comes back from Cashfree to the court's pay screen (only for a shop really in that court).
import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { db, resetDb, fakeUsers } from "./fakeDb.mjs";

process.env.SUPABASE_SERVICE_ROLE_KEY = "test-service-key-1234567890";
const admin = await import("../../app/api/admin/courts/route.js");
const pub = await import("../../app/api/courts/[slug]/route.js");
const orders = await import("../../app/api/orders/route.js");
const { lockSecret } = await import("../../lib/secretBox.js");
const A = "aaaaaaaa-1111-4111-8111-aaaaaaaaaaaa", B = "bbbbbbbb-1111-4111-8111-bbbbbbbbbbbb", C = "cccccccc-1111-4111-8111-cccccccccccc";
let ip = 30;
beforeEach(() => {
  resetDb(); ip += 1;
  process.env.PLATFORM_ADMIN_IDS = "admin-id-1";
  fakeUsers["admin-token"] = { id: "admin-id-1", email: "team@paytoken.test" };
  fakeUsers["owner-token"] = { id: "o1", email: "o@example.com" };
  db.shops.push(
    { id: A, name: "Chai Point", area: "Bay 1", owner_id: "o1", payment_mode: "cashfree", accepting_orders: true, allow_cash: true, features: [], suspended: false },
    { id: B, name: "Dosa Corner", area: "Bay 2", owner_id: "o2", payment_mode: "test", accepting_orders: true, allow_cash: true, features: [], suspended: false },
    { id: C, name: "Elsewhere", owner_id: "o3", payment_mode: "test", accepting_orders: true, features: [], suspended: false },
  );
  db.menu_items.push({ id: "tea", shop_id: A, name: "Tea", category: "Tea", price: 15, available: true, counter_only: false });
  db.shop_gateways = [{ shop_id: A, client_id: "CF-A", secret_enc: lockSecret("cfsk_ma_prod_secret_value_A"), status: "ok", issue: "", detail: "" }];
  globalThis.cashfreeCreated = [];
});
const call = (method, body, token = "admin-token") => admin[method](new Request("https://x.test/api/admin/courts", { method, headers: { authorization: `Bearer ${token}`, "content-type": "application/json" }, body: body ? JSON.stringify(body) : undefined })).then(async (r) => ({ status: r.status, json: await r.json() }));
const open = (slug) => pub.GET(new Request(`https://x.test/api/courts/${slug}`), { params: Promise.resolve({ slug }) }).then(async (r) => ({ status: r.status, json: await r.json() }));

test("team makes a court, ticks shops; the public page lists only those shops", async () => {
  assert.equal((await call("POST", { action: "create", name: "Gachibowli Drive-In" }, "owner-token")).status, 403, "owners can't make courts");
  const c = await call("POST", { action: "create", name: "Gachibowli Drive-In", area: "Gachibowli" });
  assert.equal(c.status, 200, JSON.stringify(c.json));
  assert.equal(c.json.slug, "gachibowli-drive-in");
  assert.equal((await call("POST", { action: "create", name: "Gachibowli Drive-In" })).status, 409, "same link name is refused");
  const s = await call("POST", { action: "shops", id: c.json.id, shopIds: [A, B, "not-a-uuid"] });
  assert.equal(s.json.count, 2);
  const p = await open("gachibowli-drive-in");
  assert.equal(p.status, 200);
  assert.deepEqual(p.json.shops.map((x) => x.name).sort(), ["Chai Point", "Dosa Corner"]);
  assert.equal(p.json.shops[0].owner_id, undefined, "no private shop fields on the public page");
  // Re-saving with fewer shops takes the others out.
  await call("POST", { action: "shops", id: c.json.id, shopIds: [B] });
  assert.deepEqual((await open("gachibowli-drive-in")).json.shops.map((x) => x.name), ["Dosa Corner"]);
  assert.equal(db.shops.find((x) => x.id === A).court_id, null);
  // Turned off or unknown → not found.
  await call("POST", { action: "save", id: c.json.id, name: "Gachibowli Drive-In", active: false });
  assert.equal((await open("gachibowli-drive-in")).status, 404);
  assert.equal((await open("no-such-court")).status, 404);
  assert.equal((await open("../etc")).status, 404);
});

test("an order placed from the court returns from Cashfree to the court's pay screen, to the shop's own account", async () => {
  db.food_courts.push({ id: "11111111-2222-4333-8444-555555555555", slug: "gdi", name: "GDI", area: "", active: true });
  db.shops.find((x) => x.id === A).court_id = "11111111-2222-4333-8444-555555555555";
  const place = (court) => orders.POST(new Request("https://x.test/api/orders", { method: "POST", headers: { "content-type": "application/json", "x-forwarded-for": `10.9.0.${ip++}` },
    body: JSON.stringify({ shopId: A, court, pay: "upi", phone: "9876543210", lines: [{ itemId: "tea", qty: 2 }] }) })).then(async (r) => ({ status: r.status, json: await r.json() }));
  const r = await place("gdi");
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.equal(r.json.mode, "cashfree");
  const made = globalThis.cashfreeCreated.at(-1);
  assert.match(made.returnUrl, /\/c\/gdi\/pay$/);
  assert.equal(made.amountRupees, 30, "the server prices the order");
  // A court the shop is NOT in: normal token page return.
  const r2 = await place("other-court");
  assert.equal(r2.status, 200);
  assert.match(globalThis.cashfreeCreated.at(-1).returnUrl, /\/s\/aaaaaaaa-1111-4111-8111-aaaaaaaaaaaa\/o\//);
});
