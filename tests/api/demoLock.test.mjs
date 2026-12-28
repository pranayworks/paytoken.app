// Demo dashboard: the shared demo shop's server actions are locked, except the ones that are part of the demo.
import { test } from "node:test";
import assert from "node:assert/strict";
const { middleware } = await import("../../middleware.js");
import { NextRequest } from "next/server";

const D = "de300000-0000-4000-8000-000000000001", OTHER = "954e7b9f-b504-4d90-b977-1210ea195f6c";
const run = (method, path) => {
  const res = middleware(new NextRequest(`https://paytoken.test${path}`, { method }));
  return res.status;
};

test("demo shop: settings-type actions locked", () => {
  for (const p of ["staff", "gateway", "plan-pay", "agreement", "loyalty", "menu-photo", "attendance", "orders/0a0a0a0a-0000-4000-8000-000000000000/ready-alert", ""]) {
    assert.equal(run("POST", `/api/shops/${D}/${p}`), 403, p);
  }
  assert.equal(run("PATCH", `/api/shops/${D}/staff`), 403);
  assert.equal(run("DELETE", `/api/shops/${D}/staff`), 403);
  assert.equal(run("POST", `/api/autopay/${D}`), 403);
  assert.equal(run("POST", `/api/shops/${D.toUpperCase()}/gateway`), 403, "upper-case id too");
});

test("demo shop: orders, stock and reading work", () => {
  for (const p of ["counter-order", "stock", "orders/0a0a0a0a-0000-4000-8000-000000000000/refund", "orders/0a0a0a0a-0000-4000-8000-000000000000/no-show", "waiter"]) {
    assert.equal(run("POST", `/api/shops/${D}/${p}`), 200, p);
  }
  assert.equal(run("GET", `/api/shops/${D}/staff`), 200);
  assert.equal(run("GET", `/api/shops/${D}/settlements`), 200);
});

test("real shops are never touched", () => {
  for (const p of ["staff", "gateway", "plan-pay"]) assert.equal(run("POST", `/api/shops/${OTHER}/${p}`), 200);
  assert.equal(run("POST", `/api/autopay/${OTHER}`), 200);
});
