// Fake Cashfree: tests set globalThis.cashfreeStatus[orderId] = { status, amount }.
globalThis.cashfreeStatus ||= {};
export const cashfreeConfigured = () => !globalThis.cashfreeOff;
// AutoPay (Subscriptions): the real code runs, talking to whatever fake fetch the test sets up.
import { verifyCashfreeSignature as realVerify } from "../../lib/cashfree.js";
export { createSubscription, getSubscription, cancelSubscription, subscriptionIdFor, shopIdFromSubscription } from "../../lib/cashfree.js";
globalThis.cashfreeCreated = [];
globalThis.cashfreeVendors = {};
export const cashfreeEnv = () => "sandbox";
// Shops' own accounts: keys in globalThis.cashfreeGoodKeys work; globalThis.cashfreeKeyIssue[id] makes a key fail ("keys" | "account" | "cashfree").
globalThis.cashfreeGoodKeys ||= new Set();
globalThis.cashfreeKeyIssue ||= {};
export class CashfreeError extends Error { constructor(msg, status, issue) { super(msg); this.status = status; this.issue = issue; } }
export const checkCashfreeKeys = async (creds) => {
  const issue = globalThis.cashfreeKeyIssue[creds.id];
  if (issue) return { ok: false, issue };
  return globalThis.cashfreeGoodKeys.has(`${creds.id}:${creds.secret}`) ? { ok: true } : { ok: false, issue: "keys" };
};
export const createCashfreeOrder = async (args) => {
  const issue = args.creds && globalThis.cashfreeKeyIssue[args.creds.id];
  if (issue) throw new CashfreeError("refused", issue === "keys" ? 401 : issue === "account" ? 403 : 503, issue);
  if (globalThis.cashfreeFail) throw new CashfreeError("cashfree down", 503, "cashfree");
  globalThis.cashfreeCreated.push(args); return { paymentSessionId: "session_test" };
};
export const vendorIdFor = (shopId) => "PT_" + shopId.replace(/-/g, "").slice(0, 24);
export const createVendor = async (v) => { globalThis.cashfreeVendors[v.vendorId] = v; return { status: "IN_BENE_CREATION" }; };
export const getVendorStatus = async () => "ACTIVE";
export const enableSandboxSplit = async () => { globalThis.sandboxSplitCalls = (globalThis.sandboxSplitCalls || 0) + 1; };
globalThis.cashfreeAsked = [];
export const getCashfreeOrder = async (id, creds) => { globalThis.cashfreeAsked.push({ id, creds: creds || null }); return globalThis.cashfreeStatus[id] || { status: "ACTIVE", amount: 0, ref: "" }; };
export const toCashfreeOrderId = (id) => "NK" + id.replace(/-/g, "");
export const fromCashfreeOrderId = (id) => {
  const hex = typeof id === "string" && /^NK[0-9a-f]{32}$/i.test(id) ? id.slice(2) : null;
  return hex && `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
};
export const verifyCashfreeSignature = (raw, ts, sig, secret) => sig === "valid-signature" || realVerify(raw, ts, sig, secret);
// Refunds: tests read globalThis.cashfreeRefunds; globalThis.cashfreeRefundFail makes Cashfree refuse.
globalThis.cashfreeRefunds = [];
export const refundCashfreeOrder = async (id, opts, creds) => {
  if (globalThis.cashfreeRefundFail) throw new CashfreeError("Insufficient balance for refund", 400, "cashfree");
  globalThis.cashfreeRefunds.push({ id, ...opts, creds: creds || null }); return { status: "PENDING", ref: "cfr_1" };
};
globalThis.cashfreeRefundState ||= {};
export const getCashfreeRefund = async (orderId, refundId) => ({ status: globalThis.cashfreeRefundState[refundId] || "PENDING", note: "" });
globalThis.cashfreeSettlements ||= [];
export const getSettlements = async () => globalThis.cashfreeSettlements;
// UPI app links for a payment session: globalThis.upiLinksFail = true makes Cashfree refuse.
export const upiLinks = async (sessionId) => {
  if (globalThis.upiLinksFail === "s2s") throw new CashfreeError("POST/orders/pay is not enabled or approved.", 400, "s2s");
  if (globalThis.upiLinksFail) throw new Error("cashfree down");
  return { gpay: `upi://pay?s=${sessionId}&app=gpay`, phonepe: `phonepe://pay?s=${sessionId}`, paytm: `paytmmp://pay?s=${sessionId}`, any: `upi://pay?s=${sessionId}` };
};

// Payment QR for a session: globalThis.upiQrFail = true makes Cashfree refuse.
export const upiQr = async (sessionId) => {
  if (globalThis.upiQrFail) throw new CashfreeError("cashfree down", 503, "cashfree");
  globalThis.upiQrSessions = [...(globalThis.upiQrSessions || []), sessionId];
  return "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";
};

// Payment attempts on an order: tests set globalThis.cashfreePays[orderId] = [{ status, message, utr, at }].
globalThis.cashfreePays ||= {};
export const getCashfreePayments = async (id) => globalThis.cashfreePays[id] || [];
export const getCashfreeSession = async (id) => {
  const s = globalThis.cashfreeStatus[id] || { status: "ACTIVE", amount: 0 };
  return { status: s.status, sessionId: s.status === "ACTIVE" ? `session_retry_${id.slice(0, 4)}` : "", amount: s.amount };
};
