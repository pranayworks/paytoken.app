// New client onboarding: create the shop → short welcome link → greeting with name and email →
// password set on the server → link used up → welcome email. Twice over, with every way it could go wrong.
import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { db, resetDb, fakeUsers, authUsers, resetMails } from "./fakeDb.mjs";

process.env.SUPABASE_SERVICE_ROLE_KEY = "test-service-key-1234567890";
process.env.PLATFORM_ADMIN_IDS = "admin-id-1";
process.env.NEXT_PUBLIC_SITE_URL = "https://paytoken-app.vercel.app";
const clients = await import("../../app/api/admin/clients/route.js");
const welcome = await import("../../app/api/welcome/[code]/route.js");
const forgot = await import("../../app/api/forgot/route.js");

beforeEach(() => { resetDb(); fakeUsers["admin-token"] = { id: "admin-id-1" }; });
const res = async (r) => ({ status: r.status, json: await r.json() });
const admin = (body) => clients.POST(new Request("https://x.test/api/admin/clients", { method: "POST", headers: { "content-type": "application/json", authorization: "Bearer admin-token" }, body: JSON.stringify(body) })).then(res);
const codeOf = (link) => link.split("/w/")[1];
const look = (code) => welcome.GET(new Request(`https://x.test/api/welcome/${code}`), { params: Promise.resolve({ code }) }).then(res);
const setPw = (code, password) => welcome.POST(new Request(`https://x.test/api/welcome/${code}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ password }) }), { params: Promise.resolve({ code }) }).then(res);
const newShop = () => admin({ action: "create", shopName: "Ravi Tea Point", ownerName: "Ravi Kumar", ownerEmail: "Ravi@Example.com", ownerPhone: "9876543210", businessType: "tea", planAmount: 799, slug: "ravi-tea" });

test("creating a client gives a short, neat link that greets the owner by name with their email", async () => {
  const r = await newShop();
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.match(r.json.link, /^https:\/\/paytoken-app\.vercel\.app\/w\/[A-Za-z0-9]{12}$/, "short link");
  assert.ok(r.json.link.length < 50);
  assert.equal(db.shops[0].owner_name, "Ravi Kumar");
  const g = await look(codeOf(r.json.link));
  assert.deepEqual(g.json, { state: "ok", email: "ravi@example.com", ownerName: "Ravi Kumar", shopName: "Ravi Tea Point", returning: false });
});

test("setting the password works on the server, the link is then used up, and opening it again says 'sign in'", async () => {
  const r = await newShop();
  const code = codeOf(r.json.link);
  assert.equal((await setPw(code, "short")).json.code, "short");
  const ok = await setPw(code, "chai-time-2026");
  assert.equal(ok.status, 200, JSON.stringify(ok.json));
  assert.equal(ok.json.email, "ravi@example.com");
  assert.equal(ok.json.shopId, db.shops[0].id);
  const user = authUsers.find((u) => u.email === "ravi@example.com");
  assert.equal(user.password, "chai-time-2026");
  assert.equal(user.email_confirm, true);
  assert.equal((await look(code)).json.state, "used");
  const again = await setPw(code, "someone-else-123");
  assert.equal(again.status, 410);
  assert.equal(user.password, "chai-time-2026", "a used link can't change the password");
  assert.ok(db.admin_activity.some((a) => a.action === "Owner set their password"));
});

test("an expired link, a made-up link, and an older link after a new one was made all refuse", async () => {
  const r = await newShop();
  const first = codeOf(r.json.link);
  assert.equal((await look("AAAAAAAAAAAA")).json.state, "missing");
  assert.equal((await look("../../etc")).json.state, "missing");
  // the team makes a new link: the first one stops working
  const again = await admin({ action: "link", shopId: db.shops[0].id });
  assert.equal(again.status, 200, JSON.stringify(again.json));
  assert.equal((await look(first)).json.state, "expired");
  const second = codeOf(again.json.link);
  assert.equal((await look(second)).json.ownerName, "Ravi Kumar");
  // 7 days later
  db.shop_invites.find((i) => i.code === second).expires_at = new Date(Date.now() - 1000).toISOString();
  assert.equal((await look(second)).json.state, "expired");
  assert.equal((await setPw(second, "chai-time-2026")).status, 410);
});

test("the welcome email goes to the owner (with their email and links, never the password)", async () => {
  process.env.GOOGLE_SCRIPT_URL = "https://script.google.test/exec";
  process.env.GOOGLE_SCRIPT_SECRET = "s3cret";
  const sent = [];
  const realFetch = globalThis.fetch;
  globalThis.fetch = async (url, init) => { sent.push(JSON.parse(init.body)); return new Response('{"ok":true}'); };
  try {
    const r = await newShop();
    const ok = await setPw(codeOf(r.json.link), "chai-time-2026");
    assert.equal(ok.json.emailed, true);
    const mail = sent.find((x) => x.action === "email" && x.to === "ravi@example.com");
    assert.ok(mail, "sent to the owner");
    assert.match(mail.subject, /Welcome to Paytoken, Ravi Kumar/);
    assert.match(mail.html, /ravi@example\.com/);
    assert.match(mail.html, /paytoken-app\.vercel\.app\/ravi-tea/);
    assert.ok(!mail.html.includes("chai-time-2026"), "the password is never in the email");
    assert.ok(sent.some((x) => x.to === "team" && /set their password|signed in/.test(x.subject)), "you're told too");
  } finally {
    globalThis.fetch = realFetch;
    delete process.env.GOOGLE_SCRIPT_URL; delete process.env.GOOGLE_SCRIPT_SECRET;
  }
});

const ask = (email) => forgot.POST(new Request("https://x.test/api/forgot", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email }) })).then(res);

test("forgot password: an owner gets a 1-hour reset link, the page says 'Set a new password', and it can't be spammed", async () => {
  await newShop();
  await setPw(codeOf((await admin({ action: "link", shopId: db.shops[0].id })).json.link), "chai-time-2026");
  const user = authUsers.find((u) => u.email === "ravi@example.com");
  user.last_sign_in_at = new Date().toISOString();
  const before = db.shop_invites.length;
  const r = await ask("  RAVI@example.com ");
  assert.deepEqual(r.json, { ok: true });
  const inv = db.shop_invites.at(-1);
  assert.equal(db.shop_invites.length, before + 1);
  assert.equal(inv.created_by, user.id);
  const mins = (new Date(inv.expires_at) - Date.now()) / 60000;
  assert.ok(mins > 55 && mins <= 61, "lasts 1 hour");
  const g = await look(inv.code);
  assert.equal(g.json.returning, true);
  const ok = await setPw(inv.code, "new-chai-2027");
  assert.equal(ok.status, 200);
  assert.equal(ok.json.returning, true);
  assert.equal(user.password, "new-chai-2027");
  // asking again straight away makes no new link
  await ask("ravi@example.com");
  assert.equal(db.shop_invites.length, before + 1);
});

test("forgot password: an unknown email gets the same answer and nothing is made; a bad email is refused", async () => {
  await newShop();
  const n = db.shop_invites.length;
  assert.deepEqual((await ask("nobody@example.com")).json, { ok: true });
  assert.equal(db.shop_invites.length, n);
  assert.equal(resetMails.length, 0);
  assert.equal((await ask("not-an-email")).status, 400);
});
