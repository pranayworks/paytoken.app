// Team bell (everything waiting) and team phone alerts.
import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { db, resetDb, fakeUsers } from "./fakeDb.mjs";

const bell = await import("../../app/api/admin/bell/route.js");
const push = await import("../../app/api/admin/push/route.js");
const leads = await import("../../app/api/leads/route.js");
const { indiaToday } = await import("../../lib/format.js");

const SUB = { endpoint: "https://fcm.googleapis.com/fcm/send/abc", keys: { p256dh: "BKey", auth: "auth1" } };
beforeEach(() => {
  resetDb();
  process.env.PLATFORM_ADMIN_IDS = "admin-id-1";
  fakeUsers["admin-token"] = { id: "admin-id-1", email: "team@paytoken.test" };
  fakeUsers["owner-token"] = { id: "owner-1", email: "ravi@example.com" };
  globalThis.webPush = { ok: true }; globalThis.webPushSent = [];
});
const call = (mod, method, body, token = "admin-token") => mod[method](new Request("https://x.test/api/admin/x", { method, headers: { authorization: `Bearer ${token}`, "content-type": "application/json" }, body: body ? JSON.stringify(body) : undefined })).then(async (r) => ({ status: r.status, json: await r.json() }));

test("bell lists new leads, pending verifications, open Help, due follow-ups and today's visits", async () => {
  const today = indiaToday();
  db.leads.push({ id: "l1", name: "Ravi", shop_name: "Ravi Tea", area: "Ameerpet", source: "demo", status: "new", created_at: "2027-01-01T01:00:00Z" },
    { id: "l2", name: "Old", shop_name: "Done", status: "contacted", created_at: "2026-12-01T01:00:00Z" });
  db.shop_kyc = [{ shop_id: "s1", owner_name: "Sita", status: "pending", submitted_at: "2027-01-01T02:00:00Z" }, { shop_id: "s2", status: "approved" }];
  db.help_requests = [{ id: "h1", name: "Cust", topic: "payment", message: "Money cut", status: "open", created_at: "2027-01-01T03:00:00Z" }, { id: "h2", status: "closed" }];
  db.prospects.push({ id: "p1", shop_name: "Chai Point", next_follow_up: today, status: "interested" }, { id: "p2", shop_name: "Won shop", next_follow_up: today, status: "won" },
    { id: "p3", shop_name: "Later", next_follow_up: "2099-01-01", status: "visited" });
  db.prospect_visits.push({ id: "v1", prospect_id: "p1", visited_on: today, note: "Met owner", created_at: new Date().toISOString() });
  const r = await call(bell, "GET");
  assert.equal(r.status, 200);
  const kinds = r.json.items.map((i) => i.kind).sort();
  assert.deepEqual(kinds, ["follow", "help", "kyc", "lead", "visit"]);
  assert.equal(r.json.count, 4, "today's visit is shown but not counted as waiting");
  assert.equal(r.json.items.find((i) => i.kind === "kyc").url, "/admin/clients?filter=kyc");
  assert.equal((await call(bell, "GET", null, "owner-token")).status, 403);
});

test("phone alerts: team turns on, gets a test, and a new demo request buzzes the phone", async () => {
  assert.equal((await call(push, "POST", { sub: SUB }, "owner-token")).status, 403, "shop owners can't sign up for team alerts");
  const r = await call(push, "POST", { sub: SUB, device: "Pixel", test: true });
  assert.equal(r.status, 200);
  assert.equal(db.team_push_subs.length, 1);
  assert.match(globalThis.webPushSent[0].payload.title, /Team alerts are ON/);
  globalThis.webPushSent = [];
  const l = await leads.POST(new Request("https://x.test/api/leads", { method: "POST", headers: { "content-type": "application/json", "x-forwarded-for": "9.9.9.9" }, body: JSON.stringify({ name: "Ravi Kumar", phone: "9876543210", shopName: "Ravi Tea", area: "Ameerpet" }) }));
  assert.equal(l.status, 200, JSON.stringify(await l.clone().json()));
  assert.equal(globalThis.webPushSent.length, 1);
  assert.match(globalThis.webPushSent[0].payload.title, /demo request/);
  assert.equal(globalThis.webPushSent[0].payload.url, "/admin/leads");
  // a phone that turned alerts off (410) is forgotten
  globalThis.webPush = { ok: true, gone: [SUB.endpoint] };
  await leads.POST(new Request("https://x.test/api/leads", { method: "POST", headers: { "content-type": "application/json", "x-forwarded-for": "9.9.9.8" }, body: JSON.stringify({ name: "Sita Devi", phone: "9876543211", shopName: "Sita Tiffins", area: "Kukatpally" }) }));
  assert.equal(db.team_push_subs.length, 0);
  // turn off
  db.team_push_subs.push({ endpoint: SUB.endpoint, user_id: "admin-id-1", sub: SUB, fails: 0 });
  assert.equal((await call(push, "DELETE", { endpoint: SUB.endpoint })).status, 200);
  assert.equal(db.team_push_subs.length, 0);
  globalThis.webPush = undefined;
});
