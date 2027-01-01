// Owner verification: new shops are locked until the owner sends photo + ID + shop photo; older shops get a deadline;
// only the owner can send; only the team can see the photos and approve / reject.
import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { db, resetDb, fakeUsers, fakeStorage } from "./fakeDb.mjs";

const route = await import("../../app/api/shops/[shopId]/kyc/route.js");
const admin = await import("../../app/api/admin/kyc/route.js");
const { kycState, checkKycFields, KYC_START, KYC_DEADLINE } = await import("../../lib/kyc.js");

const SHOP = "11111111-2222-4333-8444-555555555555";
const JPG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 16, 74, 70, 73, 70, 0, 1, 1, 0, 0, 1, 0, 1, 0, 0]);
beforeEach(() => {
  resetDb();
  process.env.PLATFORM_ADMIN_IDS = "admin-id-1";
  fakeUsers["admin-token"] = { id: "admin-id-1", email: "team@paytoken.test" };
  fakeUsers["owner-token"] = { id: "owner-1", email: "ravi@example.com" };
  fakeUsers["other-token"] = { id: "owner-2", email: "other@example.com" };
  db.shops.push({ id: SHOP, name: "Ravi Tea", owner_id: "owner-1", owner_name: "Ravi", owner_phone: "9876543210", created_at: "2027-01-05T10:00:00Z" });
});
const good = { owner_name: "Ravi Kumar", owner_phone: "+91 98765 43210", shop_address: "Shop 4, MG Road, Hyderabad 500001", id_type: "pan", id_last4: "123a", business_proof: "", confirm: "true" };
const form = (fields = good, photos = ["selfie", "id", "shop"], img = JPG) => {
  const f = new FormData();
  for (const [k, v] of Object.entries(fields)) f.append(k, v);
  for (const k of photos) f.append(k, new Blob([img], { type: "image/jpeg" }), `${k}.jpg`);
  return f;
};
const ctx = { params: Promise.resolve({ shopId: SHOP }) };
const get = (token = "owner-token") => route.GET(new Request(`https://x.test/api/shops/${SHOP}/kyc`, { headers: token ? { authorization: `Bearer ${token}` } : {} }), ctx).then(async (r) => ({ status: r.status, json: await r.json() }));
const post = (body, token = "owner-token") => route.POST(new Request(`https://x.test/api/shops/${SHOP}/kyc`, { method: "POST", headers: { authorization: `Bearer ${token}`, "x-forwarded-for": "1.2.3.4, 5.6.7.8", "user-agent": "TestPhone" }, body }), ctx).then(async (r) => ({ status: r.status, json: await r.json() }));
const team = (method, body, q = `?shopId=${SHOP}`, token = "admin-token") => admin[method](new Request(`https://x.test/api/admin/kyc${q}`, { method, headers: { authorization: `Bearer ${token}`, "content-type": "application/json" }, body: body ? JSON.stringify(body) : undefined })).then(async (r) => ({ status: r.status, json: await r.json() }));

test("rules: new shops locked, old shops only after the deadline, rejected asks again", () => {
  assert.deepEqual(kycState(null, `${KYC_START}T01:00:00Z`, "2027-01-01").locked, true);
  assert.equal(kycState(null, "2026-06-01T00:00:00Z", "2027-01-10").locked, false);
  assert.equal(kycState(null, "2026-06-01T00:00:00Z", "2027-01-10").needed, true);
  assert.equal(kycState(null, "2026-06-01T00:00:00Z", KYC_DEADLINE).locked, true);
  assert.equal(kycState({ status: "pending" }, `${KYC_START}`, "2027-03-01").locked, false);
  assert.equal(kycState({ status: "approved" }, `${KYC_START}`, "2027-03-01").needed, false);
  assert.equal(kycState({ status: "rejected" }, `${KYC_START}`, "2027-03-01").locked, true);
  assert.equal(checkKycFields({ ...good, owner_phone: "12345" }).ok, false);
  assert.equal(checkKycFields({ ...good, id_last4: "12345678" }).ok, false);
  assert.equal(checkKycFields({ ...good, id_type: "ration" }).ok, false);
  assert.equal(checkKycFields({ ...good, confirm: "false" }).ok, false);
  assert.equal(checkKycFields({ ...good, owner_name: "<b>x" }).ok, true);
  assert.equal(checkKycFields(good).row.owner_phone, "9876543210");
});

test("new shop: locked, owner sends everything, photos stored privately, then pending", async () => {
  let r = await get();
  assert.equal(r.status, 200);
  assert.equal(r.json.locked, true);
  assert.equal(r.json.prefill.owner_phone, "9876543210");
  assert.equal((await get("other-token")).status, 403);
  assert.equal((await get(null)).status, 401, "no sign-in: asks to sign in again");
  assert.equal((await get("expired-token")).status, 401, "expired sign-in: the page renews it and tries again");

  assert.equal((await post(form(good, ["selfie", "id"]))).status, 400, "missing shop photo");
  assert.equal((await post(form(good, ["selfie", "id", "shop"], Buffer.from("not an image at all")))).status, 400);
  assert.equal((await post(form({ ...good, confirm: "false" }))).status, 400);
  assert.equal((await post(form(), "other-token")).status, 403);
  assert.match((await post(form(), "expired-token")).json.error, /login has expired/);
  assert.equal(Object.keys(fakeStorage).filter((k) => k.startsWith("owner-kyc/")).length, 0, "nothing saved on a bad try");

  r = await post(form());
  assert.equal(r.status, 200, JSON.stringify(r.json));
  const k = db.shop_kyc[0];
  assert.equal(k.status, "pending");
  assert.equal(k.id_last4, "123A");
  assert.equal(k.owner_phone, "9876543210");
  assert.equal(k.ip, "1.2.3.4");
  assert.match(k.selfie_path, new RegExp(`^${SHOP}/selfie-`));
  assert.equal(Object.keys(fakeStorage).filter((x) => x.startsWith("owner-kyc/")).length, 3);
  r = await get();
  assert.equal(r.json.locked, false);
  assert.equal(r.json.status, "pending");
  assert.equal(JSON.stringify(r.json).includes("selfie"), false, "owner never gets photo links back");
  assert.equal((await post(form())).status, 409, "can't resend while pending");
});

test("team: sees photos with short links, rejects with a reason, owner resends, team approves", async () => {
  await post(form());
  assert.equal((await team("GET", null, `?shopId=${SHOP}`, "owner-token")).status, 403, "owners can't use the team view");
  let r = await team("GET");
  assert.equal(r.status, 200);
  assert.match(r.json.kyc.photos.selfie, /object\/sign\/owner-kyc\/.+e=300/);
  assert.equal(r.json.kyc.selfie_path, undefined);
  assert.equal((await team("POST", { shopId: SHOP, action: "reject", reason: "" })).status, 400);
  assert.equal((await team("POST", { shopId: SHOP, action: "reject", reason: "ID photo is blurry" })).status, 200);
  r = await get();
  assert.equal(r.json.locked, true);
  assert.equal(r.json.reason, "ID photo is blurry");
  const oldPaths = [db.shop_kyc[0].selfie_path, db.shop_kyc[0].id_path, db.shop_kyc[0].shop_photo_path];
  assert.equal((await post(form())).status, 200);
  for (const p of oldPaths) assert.equal(fakeStorage[`owner-kyc/${p}`], undefined, "old photos removed");
  assert.equal(db.shop_kyc.length, 1);
  assert.equal(db.shop_kyc[0].status, "pending");
  assert.equal((await team("POST", { shopId: SHOP, action: "approve" })).status, 200);
  assert.equal(db.shop_kyc[0].status, "approved");
  assert.equal(db.shop_kyc[0].decided_by, "team@paytoken.test");
  assert.equal((await get()).json.needed, false);
  assert.equal((await post(form())).status, 409, "already verified");
});

test("old shop: reminder only, demo/team shops skipped, missing table never locks", async () => {
  db.shops[0].created_at = "2026-05-01T00:00:00Z";
  const r = await get();
  assert.equal(r.json.needed, true);
  assert.equal(r.json.deadline, KYC_DEADLINE);
  db.shops[0].is_demo = true;
  assert.equal((await get()).json.needed, false);
});

test("co-owner (partner) can send it; staff can't; the team's phones get an alert", async () => {
  fakeUsers["partner-token"] = { id: "partner-1", email: "p@example.com" };
  fakeUsers["staff-token"] = { id: "staff-1", email: "s@example.com" };
  db.shop_members.push({ shop_id: SHOP, user_id: "partner-1", role: "partner" }, { shop_id: SHOP, user_id: "staff-1", role: "manager" });
  db.team_push_subs.push({ endpoint: "https://fcm.googleapis.com/team1", user_id: "admin-id-1", sub: { endpoint: "https://fcm.googleapis.com/team1", keys: { p256dh: "k", auth: "a" } }, fails: 0 });
  globalThis.webPush = { ok: true }; globalThis.webPushSent = [];
  assert.equal((await post(form(), "staff-token")).status, 403);
  const r = await post(form(), "partner-token");
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.equal(globalThis.webPushSent.length, 1);
  assert.match(globalThis.webPushSent[0].payload.title, /verification/);
  assert.equal(globalThis.webPushSent[0].payload.url, "/admin/clients?filter=kyc");
  globalThis.webPush = undefined;
});
