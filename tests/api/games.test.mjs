// Token-page games: scores only with the order's secret link code, only for paid orders from today,
// best score kept, impossible scores refused, board shows token numbers (never names).
import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { db, resetDb } from "./fakeDb.mjs";

const route = await import("../../app/api/orders/[orderId]/game/route.js");
const { challengeFor, cleanScore } = await import("../../lib/games.js");
const { indiaToday } = await import("../../lib/format.js");
const SHOP = "eeeeeeee-0000-4000-8000-000000000068";
const O1 = "aaaaaaaa-0000-4000-8000-000000000001", O2 = "aaaaaaaa-0000-4000-8000-000000000002";
beforeEach(() => {
  resetDb();
  db.shops.push({ id: SHOP, name: "Game Tea", owner_id: "o68" });
  db.orders.push({ id: O1, shop_id: SHOP, token: 7, status: "paid", access_code: "code-one", day: indiaToday(), amount: 20 });
  db.orders.push({ id: O2, shop_id: SHOP, token: 9, status: "paid", access_code: "code-two", day: indiaToday(), amount: 30 });
});
const call = (method, id, code, body, game = "gulp") => route[method](
  new Request(`https://x.test/api/orders/${id}/game?c=${code}${method === "GET" ? `&game=${game}` : ""}`, { method, headers: { "content-type": "application/json" }, body: body ? JSON.stringify(body) : undefined }),
  { params: Promise.resolve({ orderId: id }) }).then(async (r) => ({ status: r.status, json: await r.json() }));

test("rules: daily challenge is the same all day and changes by day; scores cleaned", () => {
  assert.equal(challengeFor("gulp", "2027-01-01").id, challengeFor("gulp", "2027-01-01").id);
  const week = new Set(Array.from({ length: 7 }, (_, i) => challengeFor("gulp", `2027-01-0${i + 1}`).id));
  assert.equal(week.size, 7);
  assert.equal(cleanScore("gulp", 123.6), 124);
  assert.equal(cleanScore("gulp", -1), null);
  assert.equal(cleanScore("gulp", 99999999), null);
  assert.equal(cleanScore("chess", 10), null);
  assert.equal(cleanScore("tower", "abc"), null);
});

test("save best score, see rank and today's board with token numbers only", async () => {
  assert.equal((await call("POST", O1, "wrong", { game: "gulp", score: 50 })).status, 404, "wrong code");
  let r = await call("POST", O1, "code-one", { game: "gulp", score: 120 });
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.equal(r.json.best, 120);
  r = await call("POST", O1, "code-one", { game: "gulp", score: 80 });
  assert.equal(r.json.best, 120, "lower score doesn't replace the best");
  r = await call("POST", O2, "code-two", { game: "gulp", score: 300 });
  assert.equal(r.json.rank, 1);
  r = await call("GET", O1, "code-one");
  assert.equal(r.status, 200);
  assert.equal(r.json.best, 120);
  assert.deepEqual(r.json.top.map((x) => [x.token, x.score, x.mine]), [[9, 300, false], [7, 120, true]]);
  assert.ok(r.json.challenge?.name);
  assert.equal(JSON.stringify(r.json).includes("code-two"), false);
  assert.equal(db.game_scores.find((x) => x.order_id === O1).plays, 2);
  // games are separate
  r = await call("GET", O1, "code-one", null, "tower");
  assert.equal(r.json.best, null);
  assert.equal(r.json.top.length, 0);
});

test("refused: unpaid order, yesterday's order, impossible score, unknown game", async () => {
  db.orders[0].status = "awaiting_payment";
  assert.equal((await call("POST", O1, "code-one", { game: "gulp", score: 50 })).status, 409);
  db.orders[0].status = "paid"; db.orders[0].day = "2020-01-01";
  assert.equal((await call("POST", O1, "code-one", { game: "gulp", score: 50 })).status, 409);
  db.orders[0].day = indiaToday();
  assert.equal((await call("POST", O1, "code-one", { game: "gulp", score: 10_000_000 })).status, 400);
  assert.equal((await call("POST", O1, "code-one", { game: "snake", score: 5 })).status, 400);
  assert.equal((await call("GET", O1, "code-one", null, "snake")).status, 400);
});
