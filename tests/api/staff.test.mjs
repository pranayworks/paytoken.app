// Staff logins: only the owner adds or removes staff; staff can't manage staff.
import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { db, resetDb, fakeUsers } from "./fakeDb.mjs";

const route = await import("../../app/api/shops/[shopId]/staff/route.js");
const SHOP = "33333333-4444-4555-8666-777777777777";
beforeEach(() => {
  resetDb();
  fakeUsers["owner-token"] = { id: "owner-1", email: "ravi@example.com" };
  fakeUsers["waiter-token"] = { id: "waiter-1", email: "sai@example.com" };
  db.shops.push({ id: SHOP, name: "Ravi Hotel", owner_id: "owner-1", features: ["staff"] });
});
const call = (method, body, token = "owner-token") => route[method](new Request(`https://x.test/api/shops/${SHOP}/staff`, {
  method, headers: { "content-type": "application/json", ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: body ? JSON.stringify(body) : undefined,
}), { params: Promise.resolve({ shopId: SHOP }) }).then(async (r) => ({ status: r.status, json: await r.json() }));

test("owner adds a waiter, gets a login link, changes the role and removes them", async () => {
  const r = await call("POST", { action: "add", email: "Sai@Example.com", name: "Sai", role: "waiter" });
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.equal(db.shop_members.length, 1);
  assert.equal(db.shop_members[0].email, "sai@example.com");
  assert.equal(db.shop_members[0].role, "waiter");
  assert.equal((await call("POST", { action: "add", email: "sai@example.com", name: "Sai", role: "waiter" })).status, 400, "no duplicates");
  assert.equal((await call("POST", { action: "add", email: "bad", role: "waiter" })).status, 400);
  assert.equal((await call("POST", { action: "add", email: "x@example.com", role: "boss" })).status, 400);
  const list = await call("GET");
  assert.equal(list.json.staff.length, 1);
  const id = db.shop_members[0].id;
  assert.equal((await call("POST", { action: "role", id, role: "cashier" })).status, 200);
  assert.equal(db.shop_members[0].role, "cashier");
  assert.equal((await call("POST", { action: "remove", id })).status, 200);
  assert.equal(db.shop_members.length, 0);
});

test("staff and strangers can't manage staff; plans without staff logins can't add", async () => {
  db.shop_members.push({ id: "11111111-0000-4000-8000-000000000001", shop_id: SHOP, user_id: "waiter-1", email: "sai@example.com", role: "manager" });
  assert.equal((await call("GET", null, "waiter-token")).status, 403);
  assert.equal((await call("POST", { action: "add", email: "z@example.com", role: "waiter" }, "waiter-token")).status, 403);
  assert.equal((await call("GET", null, null)).status, 403);
  db.shops[0].features = [];
  assert.equal((await call("POST", { action: "add", email: "z@example.com", role: "waiter" })).status, 403);
});

test("staff by mobile number: short link greets them, they set a password, and sign in with the number; the owner's link is untouched", async () => {
  process.env.NEXT_PUBLIC_SITE_URL = "https://paytoken-app.vercel.app";
  const welcome = await import("../../app/api/welcome/[code]/route.js");
  const { authUsers } = await import("./fakeDb.mjs");
  const { loginEmail } = await import("../../lib/staffLogin.js");
  db.shop_invites.push({ code: "OWNERLINK123", shop_id: SHOP, email: "ravi@example.com", owner_name: "Ravi", used_at: null, created_at: new Date().toISOString(), expires_at: new Date(Date.now() + 86400000).toISOString() });
  assert.equal((await call("POST", { action: "add", phone: "98765 43210", name: "", role: "waiter" })).status, 400, "name needed");
  assert.equal((await call("POST", { action: "add", phone: "12345", name: "Sai", role: "waiter" })).status, 400, "bad number");
  const r = await call("POST", { action: "add", phone: "+91 98765 43210", name: "Sai", role: "kitchen" });
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.match(r.json.link, /^https:\/\/paytoken-app\.vercel\.app\/w\/[A-Za-z0-9]{12}$/);
  assert.equal(db.shop_members[0].email, "9876543210@staff.paytoken.app");
  const list = await call("GET");
  assert.equal(list.json.staff[0].phone, "9876543210");
  const code = r.json.link.split("/w/")[1];
  const look = await welcome.GET(new Request(`https://x.test/api/welcome/${code}`), { params: Promise.resolve({ code }) });
  const g = await look.json();
  assert.equal(g.kind, "staff");
  assert.equal(g.phone, "9876543210");
  assert.equal(g.ownerName, "Sai");
  assert.equal(g.role, "Kitchen");
  const set = await welcome.POST(new Request(`https://x.test/api/welcome/${code}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ password: "kitchen-2026" }) }), { params: Promise.resolve({ code }) });
  const sj = await set.json();
  assert.equal(set.status, 200, JSON.stringify(sj));
  assert.equal(sj.landing, `/dashboard/${SHOP}/kot`);
  const u = authUsers.find((x) => x.email === "9876543210@staff.paytoken.app");
  assert.equal(u.password, "kitchen-2026");
  assert.equal(loginEmail("9876543210"), u.email, "typing the number signs in to the same login");
  assert.equal(loginEmail(" 09876543210 "), u.email);
  assert.equal(loginEmail("Ravi@Example.com"), "ravi@example.com");
  // a new staff link doesn't cancel the owner's
  await call("POST", { action: "link", id: db.shop_members[0].id });
  assert.ok(new Date(db.shop_invites.find((i) => i.code === "OWNERLINK123").expires_at) > new Date(), "owner's link still works");
});
