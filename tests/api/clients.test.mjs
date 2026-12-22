// Clients (Paytoken team): create a shop for a client, plans and payments, pause/resume,
// the shop's bank payout, money split at checkout, and short links.
import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { db, resetDb, fakeUsers, authUsers } from "./fakeDb.mjs";

process.env.SUPABASE_SERVICE_ROLE_KEY = "test-service-key-1234567890";
process.env.PLATFORM_ADMIN_IDS = "admin-id-1";
process.env.NEXT_PUBLIC_SITE_URL = "https://paytoken.test";
const clients = await import("../../app/api/admin/clients/route.js");
const orders = await import("../../app/api/orders/route.js");
const menu = await import("../../app/api/shops/[shopId]/menu/route.js");
const { addMonths, planState } = await import("../../lib/dates.js");
const { slugify, validSlug } = await import("../../lib/slug.js");

let ip = 0;
beforeEach(() => {
  resetDb();
  ip += 1;
  fakeUsers["admin-token"] = { id: "admin-id-1" };
  fakeUsers["shop-token"] = { id: "shop-owner-2" };
  globalThis.cashfreeCreated = [];
  globalThis.cashfreeVendors = {};
});
const call = (method, body, token = "admin-token") => clients[method](new Request("https://x.test/api/admin/clients", {
  method, headers: { "content-type": "application/json", ...(token ? { authorization: `Bearer ${token}` } : {}) },
  body: body ? JSON.stringify(body) : undefined,
})).then(async (r) => ({ status: r.status, json: await r.json() }));
const newClient = (o = {}) => call("POST", { action: "create", shopName: "Ravi Tea Point", businessType: "tiffin", ownerEmail: "ravi@example.com", ownerPhone: "9876543210", planName: "Monthly", planAmount: 499, ...o });

test("only the Paytoken team can see or change clients", async () => {
  assert.equal((await call("GET", null, "shop-token")).status, 403);
  assert.equal((await call("GET", null, null)).status, 403);
  assert.equal((await newClient()).status, 200);
  assert.equal((await call("POST", { action: "pause", shopId: db.shops[0].id }, "shop-token")).status, 403);
  assert.equal(db.shops[0].suspended, undefined);
});

test("creating a client makes their login, their shop with the right sample menu, a short link and a welcome link", async () => {
  const r = await newClient();
  assert.equal(r.status, 200);
  assert.equal(authUsers.length, 1);
  const shop = db.shops[0];
  assert.equal(shop.owner_id, authUsers[0].id, "the shop belongs to the client, not to the team");
  assert.equal(shop.business_type, "tiffin");
  assert.equal(shop.slug, "ravi-tea-point");
  assert.ok(db.menu_items.some((m) => m.name === "Masala dosa"), "tiffin sample menu");
  assert.match(r.json.link, /^https:\/\/paytoken\.test\/w\/[A-Za-z0-9]{12}$/, "short welcome link");
  const list = await call("GET");
  assert.equal(list.json.clients[0].owner_email, "ravi@example.com");
});

test("a second shop with the same name gets its own short link; an existing owner is reused", async () => {
  await newClient();
  await newClient({ area: "Kukatpally" });
  assert.equal(authUsers.length, 1, "same email = same owner account");
  assert.deepEqual(db.shops.map((s) => s.slug).sort(), ["ravi-tea-point", "ravi-tea-point-2"]);
  assert.equal(db.shops[1].owner_id, db.shops[0].owner_id);
});

test("bad client details are refused", async () => {
  assert.equal((await newClient({ ownerEmail: "not-an-email" })).status, 400);
  assert.equal((await newClient({ shopName: "" })).status, 400);
  assert.equal((await newClient({ ownerPhone: "12345" })).status, 400);
  assert.equal(db.shops.length, 0);
});

test("recording a payment saves it and extends the plan from the right date", async () => {
  await newClient({ paidUntil: "2099-01-31" });
  const id = db.shops[0].id;
  const r = await call("POST", { action: "payment", shopId: id, amount: 499, months: 1, method: "UPI" });
  assert.equal(r.status, 200);
  assert.equal(db.shops[0].paid_until, "2099-02-28", "extends from the current end date, end-of-month safe");
  assert.equal(db.client_payments.length, 1);
  db.shops[0].paid_until = "2020-01-01"; // ran out long ago
  db.shops[0].suspended = true;
  const r2 = await call("POST", { action: "payment", shopId: id, amount: 1497, months: 3 });
  assert.ok(r2.json.paidUntil > "2026-01-01", "extends from today when the plan had run out");
  assert.equal(db.shops[0].suspended, false, "paying resumes a paused shop");
  assert.equal((await call("POST", { action: "payment", shopId: id, amount: 0 })).status, 400);
  const list = await call("GET");
  assert.equal(list.json.clients[0].total_paid, 499 + 1497);
});

test("pausing a client stops QR orders and the menu shows 'paused'; resuming brings them back", async () => {
  await newClient();
  const shop = db.shops[0];
  Object.assign(shop, { accepting_orders: true, payment_mode: "test" }); // database defaults
  const item = db.menu_items.find((m) => m.shop_id === shop.id && m.price > 0);
  item.available = true;
  await call("POST", { action: "pause", shopId: shop.id });
  const place = () => orders.POST(new Request("https://x.test/api/orders", {
    method: "POST", headers: { "content-type": "application/json", "x-forwarded-for": `10.5.0.${ip}` },
    body: JSON.stringify({ shopId: shop.id, lines: [{ itemId: item.id, qty: 1 }] }),
  }));
  const r = await place();
  assert.equal(r.status, 400);
  assert.equal((await r.json()).code, "paused");
  const m = await (await menu.GET(new Request("https://x.test/m"), { params: Promise.resolve({ shopId: shop.id }) })).json();
  assert.equal(m.shop.accepting_orders, false);
  assert.equal(m.shop.suspended, undefined, "customers aren't told why");
  await call("POST", { action: "resume", shopId: shop.id });
  assert.equal((await place()).status, 200);
});

test("editing: short link rules, payment mode and the shop's share are checked", async () => {
  await newClient();
  const id = db.shops[0].id;
  db.shops[0].slug = null; // an old shop made before short links: one can still be added once
  assert.equal((await call("POST", { action: "update", shopId: id, slug: "admin" })).status, 400, "website page names are reserved");
  assert.equal((await call("POST", { action: "update", shopId: id, slug: "Bad Link!" })).status, 400);
  assert.equal((await call("POST", { action: "update", shopId: id, splitPercent: 0 })).status, 400);
  assert.equal((await call("POST", { action: "update", shopId: id, splitPercent: 101 })).status, 400);
  assert.equal((await call("POST", { action: "update", shopId: id, paymentMode: "phonepe" })).status, 400);
  Object.assign(db.shops.find((x) => x.id === id), { cf_vendor_id: "PT_y", cf_vendor_status: "ACTIVE" }); // bank verified first
  assert.equal((await call("POST", { action: "update", shopId: id, slug: "ravi-tea", splitPercent: 98.5, paymentMode: "cashfree" })).status, 200);
  assert.equal(db.shops[0].slug, "ravi-tea");
  assert.equal(db.shops[0].split_percent, 98.5);
});

test("adding the shop's bank: validated, sent to Cashfree, and only the last 4 digits are kept", async () => {
  await newClient();
  const id = db.shops[0].id;
  const bank = { action: "payout", shopId: id, kind: "bank", holder: "Ravi Kumar", accountNumber: "123456789012", ifsc: "SBIN0001234", pan: "ABCDE1234F", email: "ravi@example.com", phone: "9876543210" };
  assert.equal((await call("POST", { ...bank, pan: "123" })).status, 400);
  assert.equal((await call("POST", { ...bank, ifsc: "SBI123" })).status, 400);
  assert.equal((await call("POST", { ...bank, accountNumber: "12ab" })).status, 400);
  const r = await call("POST", bank);
  assert.equal(r.status, 200);
  const shop = db.shops[0];
  assert.match(shop.cf_vendor_id, /^PT_[0-9a-f]{24}$/);
  assert.equal(shop.payout_last4, "9012");
  assert.ok(!JSON.stringify(shop).includes("123456789012"), "the full account number is never stored");
  assert.equal(globalThis.cashfreeVendors[shop.cf_vendor_id].payout.accountNumber, "123456789012", "Cashfree gets the full number");
  const s = await call("POST", { action: "payoutStatus", shopId: id });
  assert.equal(s.json.status, "ACTIVE");
});

test("live payments never land in Paytoken's account: off until the shop's bank is approved, then split to it", async () => {
  await newClient();
  const shop = db.shops[0];
  Object.assign(shop, { accepting_orders: true, payment_mode: "cashfree", cf_vendor_id: "PT_abc", cf_vendor_status: "IN_BENE_CREATION", split_percent: 98 });
  const item = db.menu_items.find((m) => m.shop_id === shop.id && m.price > 0);
  item.available = true;
  const place = () => orders.POST(new Request("https://x.test/api/orders", {
    method: "POST", headers: { "content-type": "application/json", "x-forwarded-for": `10.6.${ip}.${globalThis.cashfreeCreated.length}` },
    body: JSON.stringify({ shopId: shop.id, phone: "9876543210", lines: [{ itemId: item.id, qty: 1 }] }),
  }));
  const before = globalThis.cashfreeCreated.length;
  const r0 = await place();
  assert.equal(r0.status, 503, "not approved yet: online payment is off, customers pay at the counter");
  assert.equal((await r0.json()).code, "payDown");
  assert.equal(globalThis.cashfreeCreated.length, before, "no payment was started into Paytoken's account");
  shop.cf_vendor_status = "ACTIVE";
  assert.equal((await place()).status, 200);
  assert.deepEqual(globalThis.cashfreeCreated.at(-1).split, { vendorId: "PT_abc", percent: 98 });
});

test("plan dates and short links", () => {
  assert.equal(addMonths("2026-01-31", 1), "2026-02-28");
  assert.equal(addMonths("2026-12-15", 1), "2027-01-15");
  assert.equal(planState(null, "2026-12-14"), "none");
  assert.equal(planState("2026-12-13", "2026-12-14"), "overdue");
  assert.equal(planState("2026-12-18", "2026-12-14"), "due");
  assert.equal(planState("2027-01-30", "2026-12-14"), "active");
  assert.equal(slugify("Sri Sai Tea & Snacks!!"), "sri-sai-tea-snacks");
  assert.equal(validSlug("ravi-tea"), true);
  assert.equal(validSlug("features"), false);
  assert.equal(validSlug("a"), false);
  assert.equal(validSlug("x--y"), false);
});

test("a shop can't go live with real payments until its own bank account is ACTIVE", async () => {
  await newClient();
  const id = db.shops[0].id;
  let r = await call("POST", { action: "update", shopId: id, paymentMode: "cashfree" });
  assert.equal(r.status, 400);
  assert.match(r.json.error, /own Cashfree account/);
  assert.equal(db.shops[0].payment_mode ?? "test", "test");
  Object.assign(db.shops[0], { cf_vendor_id: "PT_x", cf_vendor_status: "ACTIVE" });
  r = await call("POST", { action: "update", shopId: id, paymentMode: "cashfree" });
  assert.equal(r.status, 200);
  assert.equal(db.shops[0].payment_mode, "cashfree");
});

test("your own demo shop (owned by a team login) can go live without a payout account; a client's shop still can't", async () => {
  await newClient();
  const shop = db.shops[0];
  let r = await call("POST", { action: "update", shopId: shop.id, paymentMode: "cashfree" });
  assert.equal(r.status, 400, "a client's shop is blocked");
  shop.owner_id = "admin-id-1";
  r = await call("POST", { action: "update", shopId: shop.id, paymentMode: "cashfree" });
  assert.equal(r.status, 200);
  assert.equal(shop.payment_mode, "cashfree");
});

test("plans: yearly billing is saved, a setup fee never moves the plan date, and payments remember what they were for", async () => {
  await newClient({ planName: "Busy shop · Yearly", planAmount: 4999, billingCycle: "yearly", paidUntil: "2027-01-10" });
  const shop = db.shops[0];
  assert.equal(shop.billing_cycle, "yearly");
  let r = await call("POST", { action: "payment", shopId: shop.id, amount: 999, months: 12, kind: "setup" });
  assert.equal(r.status, 200);
  assert.equal(shop.paid_until, "2027-01-10", "setup fee doesn't extend the plan");
  assert.equal(db.client_payments.at(-1).kind, "setup");
  assert.equal(db.client_payments.at(-1).period_to, null);
  r = await call("POST", { action: "payment", shopId: shop.id, amount: 4999, months: 12, kind: "plan" });
  assert.equal(shop.paid_until, "2028-01-10");
  assert.equal(db.client_payments.at(-1).kind, "plan");
  assert.equal((await call("POST", { action: "update", shopId: shop.id, billingCycle: "weekly" })).status, 400);
  assert.equal((await call("POST", { action: "update", shopId: shop.id, billingCycle: "monthly", planAmount: 499 })).status, 200);
  assert.equal(shop.billing_cycle, "monthly");
  const list = await call("GET");
  assert.deepEqual(list.json.clients[0].payments.map((p) => p.kind).sort(), ["plan", "setup"]);
});

test("Cashfree test mode: the list says so, and Easy Split can be switched on only in test mode", async () => {
  const before = process.env.CASHFREE_ENV;
  try {
    delete process.env.CASHFREE_ENV;
    globalThis.sandboxSplitCalls = 0;
    assert.equal((await call("GET")).json.cashfreeEnv, "sandbox");
    assert.equal((await call("POST", { action: "sandboxSplit" }, "shop-token")).status, 403);
    assert.equal(globalThis.sandboxSplitCalls, 0);
    assert.equal((await call("POST", { action: "sandboxSplit" })).status, 200);
    assert.equal(globalThis.sandboxSplitCalls, 1);
    process.env.CASHFREE_ENV = "production";
    assert.equal((await call("GET")).json.cashfreeEnv, "production");
    assert.equal((await call("POST", { action: "sandboxSplit" })).status, 400);
    assert.equal(globalThis.sandboxSplitCalls, 1);
  } finally {
    if (before === undefined) delete process.env.CASHFREE_ENV; else process.env.CASHFREE_ENV = before;
  }
});

test("Record payment also writes the payment to your Google Sheet (when the script is set up)", async () => {
  process.env.GOOGLE_SCRIPT_URL = "https://script.google.test/exec";
  process.env.GOOGLE_SCRIPT_SECRET = "s3cret";
  const sent = [];
  const realFetch = globalThis.fetch;
  globalThis.fetch = async (url, init) => { if (String(url).startsWith("https://script.google.test")) { sent.push(JSON.parse(init.body)); return new Response('{"ok":true}'); } return realFetch(url, init); };
  try {
    await newClient();
    const r = await call("POST", { action: "payment", shopId: db.shops[0].id, amount: 3800, months: 1, method: "UPI" });
    assert.equal(r.status, 200, JSON.stringify(r.json));
    const row = sent.find((x) => x.action === "payment");
    assert.equal(row.payment.amount, 3800);
    assert.equal(row.payment.shop, "Ravi Tea Point");
    assert.match(row.payment.ref, /^PT-/);
  } finally {
    globalThis.fetch = realFetch;
    delete process.env.GOOGLE_SCRIPT_URL; delete process.env.GOOGLE_SCRIPT_SECRET;
  }
});

test("editing: shop name, area and the owner's login email can change; a set short link can't", async () => {
  await newClient();
  const s = db.shops[0];
  if (!s.slug) s.slug = "first-link";
  const r = await call("POST", { action: "update", shopId: s.id, shopName: "Nature Kitchen Tea", area: "Kukatpally" });
  assert.equal(r.status, 200);
  assert.equal(s.name, "Nature Kitchen Tea");
  assert.equal(s.area, "Kukatpally");
  assert.equal((await call("POST", { action: "update", shopId: s.id, shopName: "x" })).status, 400, "too short");
  const old = s.slug;
  const bad = await call("POST", { action: "update", shopId: s.id, slug: "new-link" });
  assert.equal(bad.status, 400, "printed QRs use the short link");
  assert.equal(s.slug, old);
  const u = authUsers.find((x) => x.id === s.owner_id);
  assert.equal((await call("POST", { action: "update", shopId: s.id, ownerEmail: "not-an-email" })).status, 400);
  assert.equal((await call("POST", { action: "update", shopId: s.id, ownerEmail: "New.Owner@Example.com" })).status, 200);
  assert.equal(u.email, "new.owner@example.com");
});
