// Payment confirmation: the gateway is asked directly, and the amount must match exactly before a token is given.
import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { db, resetDb } from "./fakeDb.mjs";

process.env.SUPABASE_SERVICE_ROLE_KEY = "test-service-key-1234567890";
const { confirmPayment } = await import("../../lib/payments.js");
const SHOP = "11111111-2222-4333-8444-555555555555";
const order = (o) => ({ id: "aaaaaaaa-2222-4333-8444-555555555555", shop_id: SHOP, status: "awaiting_payment", amount: 30, token: null, ...o });
beforeEach(() => {
  resetDb();
  globalThis.phonepeStatus = {}; globalThis.cashfreeStatus = {};
  db.shops.push({ id: SHOP, name: "Ravi", payment_mode: "cashfree" });
});

test("already paid: returns the token, asks nobody", async () => {
  assert.equal(await confirmPayment(order({ status: "paid", token: 12 })), 12);
});

test("Cashfree: paid with the exact amount → token; not yet paid → nothing; wrong amount → refused", async () => {
  const o = order({ payment_mode: "cashfree" });
  db.orders.push({ ...o });
  globalThis.cashfreeStatus[o.id] = { status: "ACTIVE", amount: 30, ref: "" };
  assert.equal(await confirmPayment(o), null);
  globalThis.cashfreeStatus[o.id] = { status: "PAID", amount: 29.99, ref: "1" };
  await assert.rejects(confirmPayment(o), /does not match/);
  globalThis.cashfreeStatus[o.id] = { status: "PAID", amount: 30, ref: "777" };
  const token = await confirmPayment(o);
  assert.ok(token, "token given");
  assert.equal(db.orders[0].status, "paid");
  assert.equal(db.orders[0].payment_ref, "CF-777");
});

test("PhonePe (older shops): completed with the exact amount → token; otherwise nothing or refused", async () => {
  const o = order({ payment_mode: "phonepe" });
  db.orders.push({ ...o });
  assert.equal(await confirmPayment(o), null, "pending");
  globalThis.phonepeStatus[o.id] = { state: "COMPLETED", amountPaise: 2999, transactionId: "T1" };
  await assert.rejects(confirmPayment(o), /does not match/);
  globalThis.phonepeStatus[o.id] = { state: "COMPLETED", amountPaise: 3000, transactionId: "T2" };
  assert.ok(await confirmPayment(o));
  assert.equal(db.orders[0].payment_ref, "T2");
});

test("cash and test orders are never 'confirmed' by a gateway", async () => {
  assert.equal(await confirmPayment(order({ payment_mode: "cash" })), null);
  assert.equal(await confirmPayment(order({ payment_mode: "test" })), null);
});

import { fakeRpc } from "./fakeDb.mjs";
const { confirmTablePayment } = await import("../../lib/tablePay.js");
test("table bill payment: exact amount only, never twice, test payments not via the gateway", async () => {
  const confirmed = [];
  fakeRpc.table_pay_confirm = async (a) => { confirmed.push(a); return { data: true, error: null }; };
  const pay = { id: "bbbbbbbb-2222-4333-8444-555555555555", shop_id: SHOP, amount: 250, status: "awaiting", mode: "cashfree" };
  assert.equal(await confirmTablePayment(null), false);
  assert.equal(await confirmTablePayment({ ...pay, status: "paid" }), true, "already paid");
  assert.equal(await confirmTablePayment({ ...pay, status: "failed" }), false);
  assert.equal(await confirmTablePayment(pay), false, "Cashfree not paid yet");
  globalThis.cashfreeStatus[pay.id] = { status: "PAID", amount: 249, ref: "9" };
  await assert.rejects(confirmTablePayment(pay), /does not match the bill/);
  globalThis.cashfreeStatus[pay.id] = { status: "PAID", amount: 250, ref: "9" };
  assert.equal(await confirmTablePayment(pay), true);
  assert.deepEqual(confirmed.at(-1), { p_payment: pay.id, p_ref: "CF-9" });
  const pp = { ...pay, mode: "phonepe" };
  assert.equal(await confirmTablePayment(pp), false, "PhonePe pending");
  globalThis.phonepeStatus[pay.id] = { state: "COMPLETED", amountPaise: 24999 };
  await assert.rejects(confirmTablePayment(pp), /does not match/);
  globalThis.phonepeStatus[pay.id] = { state: "COMPLETED", amountPaise: 25000, transactionId: "" };
  assert.equal(await confirmTablePayment(pp), true);
  assert.equal(confirmed.at(-1).p_ref, "PHONEPE");
  assert.equal(await confirmTablePayment({ ...pay, mode: "test" }), false, "test payments only through the test button");
  fakeRpc.table_pay_confirm = async () => ({ data: null, error: new Error("db down") });
  await assert.rejects(confirmTablePayment(pay), /db down/);
  delete fakeRpc.table_pay_confirm;
});
