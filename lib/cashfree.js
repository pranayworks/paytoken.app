import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";

// Cashfree Payment Gateway (PG API).
// Docs: https://www.cashfree.com/docs/api-reference/payments/latest/orders/create

const API_VERSION = "2026-01-01";
// Same live/test setting for Paytoken's own account and for shops' own accounts.
export const cashfreeEnv = () => (process.env.CASHFREE_ENV === "production" ? "production" : "sandbox");
// creds: a shop's own Cashfree account { id, secret }. Without it, Paytoken's own account (Vercel settings).
const base = () => (cashfreeEnv() === "production" ? "https://api.cashfree.com/pg" : "https://sandbox.cashfree.com/pg");

export const cashfreeConfigured = () => !!(process.env.CASHFREE_CLIENT_ID && process.env.CASHFREE_CLIENT_SECRET);

const headers = (creds) => ({
  "Content-Type": "application/json",
  "x-api-version": API_VERSION,
  "x-client-id": creds ? creds.id : process.env.CASHFREE_CLIENT_ID,
  "x-client-secret": creds ? creds.secret : process.env.CASHFREE_CLIENT_SECRET,
});

// Why a shop's own Cashfree account refused: "keys" (wrong or old keys), "account" (KYC, frozen or not live yet),
// "cashfree" (Cashfree down or unreachable). Kept short so the shop owner can be told what to do.
export function cashfreeIssue(status, message = "") {
  const m = String(message).toLowerCase();
  if (status === 401 || /authenticat|client id|client secret|invalid credential/.test(m)) return "keys";
  if (/orders\/pay|orders\/sessions|s2s|seamless/.test(m)) return "s2s"; // "POST/orders/pay is not enabled": only the direct UPI app / QR extra, payments still work
  if (/whitelist|domain|return_url|origin|referer/.test(m)) return "whitelist";
  if (status === 403 || /kyc|not active|inactive|suspend|blocked|frozen|not enabled|not allowed|activation/.test(m)) return "account";
  return "cashfree";
}
export class CashfreeError extends Error {
  constructor(msg, status, issue) { super(msg); this.status = status; this.issue = issue; }
}

// Checks a shop's own keys without charging anything: asks for an order that doesn't exist.
// "Not found" means Cashfree accepted the keys. Returns { ok: true } or { ok: false, issue }.
export async function checkCashfreeKeys(creds) {
  try {
    const res = await fetch(`${base()}/orders/NKpaytokenkeycheck`, { headers: headers(creds), cache: "no-store" });
    if (res.status === 404) return { ok: true };
    const j = await res.json().catch(() => ({}));
    if (res.ok) return { ok: true };
    return { ok: false, issue: cashfreeIssue(res.status, `${j.message || ""} ${j.code || ""}`), detail: String(j.message || j.code || `HTTP ${res.status}`).slice(0, 200) };
  } catch {
    return { ok: false, issue: "cashfree" };
  }
}

// Cashfree order ids allow letters, digits, "-" and "_". "NK" + our uuid without dashes.
export const toCashfreeOrderId = (orderId) => "NK" + orderId.replace(/-/g, "");
export const fromCashfreeOrderId = (id) => {
  const hex = typeof id === "string" && /^NK[0-9a-f]{32}$/i.test(id) ? id.slice(2) : null;
  return hex && `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
};

// Creates a Cashfree order and returns the session id the browser checkout needs.
// split: { vendorId, percent } sends that share of the payment to the shop's own bank (Easy Split).
export async function createCashfreeOrder({ orderId, amountRupees, phone, returnUrl, notifyUrl, split, creds, note }) {
  const res = await fetch(`${base()}/orders`, {
    method: "POST",
    headers: { ...headers(creds), "x-idempotency-key": orderId },
    body: JSON.stringify({
      order_id: toCashfreeOrderId(orderId),
      order_amount: amountRupees,
      order_currency: "INR",
      customer_details: { customer_id: `c${phone}`, customer_phone: phone },
      order_meta: { return_url: returnUrl, ...(notifyUrl?.startsWith("https://") ? { notify_url: notifyUrl } : {}) },
      order_note: note || "Paytoken order",
      ...(split?.vendorId ? { order_splits: [{ vendor_id: split.vendorId, percentage: Number(split.percent) }] } : {}),
    }),
    cache: "no-store",
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok || !json.payment_session_id) {
    const said = String(json.message || json.code || "").slice(0, 200);
    const err = new CashfreeError(`Cashfree order could not be created (${res.status})${said ? `: ${said}` : ""}`, res.status, cashfreeIssue(res.status, `${json.message || ""} ${json.code || ""}`));
    err.detail = said; // Cashfree's own words, shown to the team and the owner
    throw err;
  }
  return { paymentSessionId: json.payment_session_id };
}

// Asks Cashfree for the real status. order_status is PAID when the money has arrived.
export async function getCashfreeOrder(orderId, creds) {
  const res = await fetch(`${base()}/orders/${toCashfreeOrderId(orderId)}`, { headers: headers(creds), cache: "no-store" });
  if (!res.ok) throw new Error(`Cashfree status check failed (${res.status})`);
  const json = await res.json();
  return { status: json.order_status, amount: Number(json.order_amount), ref: json.cf_order_id ? String(json.cf_order_id) : "" };
}

// The payment attempts on an order (newest first): SUCCESS, FAILED, USER_DROPPED (closed the app), CANCELLED,
// PENDING (bank still deciding) or NOT_ATTEMPTED. bank_reference is the UPI reference (UTR) the customer's bank shows.
export async function getCashfreePayments(orderId, creds) {
  const res = await fetch(`${base()}/orders/${toCashfreeOrderId(orderId)}/payments`, { headers: headers(creds), cache: "no-store" });
  if (!res.ok) throw new Error(`Cashfree payments check failed (${res.status})`);
  const list = await res.json().catch(() => []);
  return (Array.isArray(list) ? list : []).map((p) => ({
    status: String(p.payment_status || ""), message: String(p.payment_message || "").slice(0, 160),
    utr: p.bank_reference ? String(p.bank_reference).slice(0, 40) : "", at: p.payment_time || p.payment_completion_time || "",
  })).sort((x, y) => String(y.at).localeCompare(String(x.at)));
}

// A new payment session for an order that is still open (the customer's first try failed or they closed it).
export async function getCashfreeSession(orderId, creds) {
  const res = await fetch(`${base()}/orders/${toCashfreeOrderId(orderId)}`, { headers: headers(creds), cache: "no-store" });
  if (!res.ok) throw new Error(`Cashfree order check failed (${res.status})`);
  const json = await res.json();
  return { status: json.order_status, sessionId: json.payment_session_id || "", amount: Number(json.order_amount) };
}

// Gives money back to the customer's own UPI / card for a paid order (part or all of it).
// refundId: 3–40 letters, numbers, _ or -; the same id twice never refunds twice.
export async function refundCashfreeOrder(orderId, { amount, refundId, note }, creds) {
  const res = await fetch(`${base()}/orders/${toCashfreeOrderId(orderId)}/refunds`, {
    method: "POST", headers: headers(creds), cache: "no-store",
    body: JSON.stringify({ refund_amount: Number(amount), refund_id: refundId, refund_note: String(note || "Item not available").slice(0, 100), refund_speed: "STANDARD" }),
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new CashfreeError(json.message || `Cashfree refund failed (${res.status})`, res.status, cashfreeIssue(res.status, json.message));
  return { status: json.refund_status || "PENDING", ref: json.cf_refund_id ? String(json.cf_refund_id) : "" };
}

// Where a refund is now: SUCCESS (reached the customer), PENDING, CANCELLED or ONHOLD.
export async function getCashfreeRefund(orderId, refundId, creds) {
  const res = await fetch(`${base()}/orders/${toCashfreeOrderId(orderId)}/refunds/${encodeURIComponent(refundId)}`, { headers: headers(creds), cache: "no-store" });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new CashfreeError(json.message || `Cashfree refund check failed (${res.status})`, res.status, cashfreeIssue(res.status, json.message));
  return { status: json.refund_status || "PENDING", note: json.status_description || "" };
}

// Money sent to the shop's bank (settlements) between two dates. Returns a short list, newest first.
export async function getSettlements(creds, fromIso, toIso) {
  const res = await fetch(`${base()}/settlements`, {
    method: "POST", headers: headers(creds), cache: "no-store",
    body: JSON.stringify({ pagination: { limit: 20 }, filters: { start_date: fromIso, end_date: toIso } }),
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new CashfreeError(json.message || `Cashfree settlements failed (${res.status})`, res.status, cashfreeIssue(res.status, json.message));
  const rows = Array.isArray(json.data) ? json.data : Array.isArray(json) ? json : [];
  const num = (...v) => { for (const x of v) { const n = Number(x); if (Number.isFinite(n) && x !== null && x !== "") return n; } return 0; };
  return rows.map((r) => ({
    id: String(r.cf_settlement_id ?? r.settlement_id ?? ""),
    amount: num(r.amount_settled, r.settlement_amount, r.net_amount),
    collected: num(r.payment_amount, r.total_amount, r.amount_settled, r.settlement_amount),
    charges: num(r.service_charge) + num(r.service_tax),
    status: String(r.status || r.settlement_status || "").toUpperCase(),
    utr: String(r.settlement_utr || r.transfer_utr || r.utr || ""),
    at: r.transfer_time || r.settled_on || r.settlement_date || r.settlement_initiated_on || r.payment_till || null,
    from: r.payment_from || null,
    till: r.payment_till || null,
  })).sort((a, b) => String(b.at || "").localeCompare(String(a.at || "")));
}

// "Open UPI app directly": asks Cashfree for the UPI app links of an order (GPay, PhonePe, Paytm…), so the customer
// goes straight to their UPI app instead of Cashfree's payment page. Needs only the order's payment session.
const UPI_LINK = /^(upi|tez|gpay|phonepe|paytmmp|paytm|bhim|credpay|intent):\/\//i;
export async function upiLinks(paymentSessionId) {
  const res = await fetch(`${base()}/orders/sessions`, {
    method: "POST", cache: "no-store",
    headers: { "Content-Type": "application/json", "x-api-version": API_VERSION },
    body: JSON.stringify({ payment_session_id: paymentSessionId, payment_method: { upi: { channel: "link" } } }),
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new CashfreeError(json.message || `Cashfree UPI links failed (${res.status})`, res.status, cashfreeIssue(res.status, json.message));
  const p = json?.data?.payload || {};
  const out = {};
  for (const k of ["gpay", "phonepe", "paytm", "bhim", "default"]) if (typeof p[k] === "string" && UPI_LINK.test(p[k]) && p[k].length < 2000) out[k] = p[k];
  if (!out.default) throw new CashfreeError("No UPI link from Cashfree", 502, "cashfree");
  return out;
}

// Staff counter: a dynamic UPI QR for this order (amount fixed), for a customer who can't scan the menu QR.
// The customer scans it with any UPI app. Returns a data: URL of the PNG.
export async function upiQr(paymentSessionId) {
  const res = await fetch(`${base()}/orders/sessions`, {
    method: "POST", cache: "no-store",
    headers: { "Content-Type": "application/json", "x-api-version": API_VERSION },
    body: JSON.stringify({ payment_session_id: paymentSessionId, payment_method: { upi: { channel: "qrcode" } } }),
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new CashfreeError(json.message || `Cashfree QR failed (${res.status})`, res.status, cashfreeIssue(res.status, json.message));
  const raw = json?.data?.payload?.qrcode;
  if (typeof raw !== "string" || raw.length < 100 || raw.length > 200000) throw new CashfreeError("No QR from Cashfree", 502, "cashfree");
  const b64 = raw.replace(/^data:image\/png;base64,/i, "");
  if (!/^[A-Za-z0-9+/=\s]+$/.test(b64)) throw new CashfreeError("Bad QR from Cashfree", 502, "cashfree");
  return `data:image/png;base64,${b64.replace(/\s+/g, "")}`;
}

// Webhook check: base64(HMAC-SHA256(timestamp + rawBody, client secret)) must equal x-webhook-signature.
// secret: a shop's own client secret, for payments made to its own Cashfree account.
export function verifyCashfreeSignature(rawBody, timestamp, signature, secret = process.env.CASHFREE_CLIENT_SECRET) {
  if (!secret || !timestamp || !signature) return false;
  const expected = createHmac("sha256", secret).update(timestamp + rawBody).digest("base64");
  const a = Buffer.from(expected);
  const b = Buffer.from(signature);
  return a.length === b.length && timingSafeEqual(a, b);
}

// Sandbox only: switches Easy Split on for our own test merchant (no request to Cashfree needed).
// Not idempotent: every call adds two sample vendors, so the admin calls it once.
// Docs: https://www.cashfree.com/docs/api-reference/payments/latest/simulation/enable-easy-split-sandbox
export async function enableSandboxSplit() {
  if (process.env.CASHFREE_ENV === "production") throw new Error("Only for test mode");
  const res = await fetch(`${base()}/simulate/easy-split/enable`, { method: "POST", headers: headers() });
  if (res.status !== 202 && !res.ok) {
    const j = await res.json().catch(() => ({}));
    throw new Error(j.message || `Cashfree said ${res.status}`);
  }
}

// ---------- Easy Split vendors: one per shop, so its customers' money settles to its own bank ----------
// Docs: https://www.cashfree.com/docs/api-reference/payments/latest/easy-split/create-vendor
// Easy Split must be switched on for the Cashfree account first (ask Cashfree support).

export const vendorIdFor = (shopId) => "PT_" + shopId.replace(/-/g, "").slice(0, 24);

// payout: { kind: "bank", accountNumber, ifsc, holder } or { kind: "upi", vpa, holder }
export async function createVendor({ vendorId, name, email, phone, pan, payout }) {
  const body = {
    vendor_id: vendorId,
    status: "ACTIVE",
    name,
    email,
    phone,
    verify_account: true,
    dashboard_access: false,
    schedule_option: 1,
    kyc_details: { account_type: "Proprietorship", business_type: "Food", pan },
    ...(payout.kind === "upi"
      ? { upi: { vpa: payout.vpa, account_holder: payout.holder } }
      : { bank: { account_number: payout.accountNumber, account_holder: payout.holder, ifsc: payout.ifsc } }),
  };
  const res = await fetch(`${base()}/easy-split/vendors`, {
    method: "POST",
    headers: { ...headers(), "x-idempotency-key": vendorId },
    body: JSON.stringify(body),
    cache: "no-store",
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(json?.message || `Cashfree could not add the bank account (${res.status})`);
  return { status: String(json.status || "IN_BENE_CREATION") };
}

export async function getVendorStatus(vendorId) {
  const res = await fetch(`${base()}/easy-split/vendors/${encodeURIComponent(vendorId)}`, { headers: headers(), cache: "no-store" });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(json?.message || `Cashfree status check failed (${res.status})`);
  return String(json.status || "");
}

// ---------- Subscriptions (UPI AutoPay / eNACH / card): the shop's Paytoken plan fee, charged automatically ----------
// Docs: https://www.cashfree.com/docs/payments/subscription/upi-autopay-integration
// Subscriptions must be switched on for the Cashfree account first (ask Cashfree support; it isn't self-serve).

// Our subscription ids: "PTS_" + shop id without dashes + "_" + a short time stamp (a new one each time a link is made).
export const subscriptionIdFor = (shopId, now = Date.now()) => `PTS_${shopId.replace(/-/g, "")}_${now.toString(36)}`;
export const shopIdFromSubscription = (id) => {
  const m = typeof id === "string" && id.match(/^PTS_([0-9a-f]{32})_/i);
  const hex = m && m[1];
  return hex ? `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}` : null;
};

// Cashfree accepts only letters, numbers, spaces and a few marks in names ("Chai · Monthly ₹799" is refused).
export const cfText = (v, max, fallback) => {
  const t = String(v || "").normalize("NFKD").replace(/[^A-Za-z0-9 _.-]/g, " ").replace(/\s+/g, " ").trim().slice(0, max).trim();
  return t.length >= 2 ? t : fallback;
};

// PERIODIC plan: Cashfree debits `amount` every month (or year) by itself once the owner approves.
// The first debit is on `firstCharge` (the day the current plan runs out), so nobody pays twice for the same days.
export async function createSubscription({ subscriptionId, amount, cycle, firstCharge, planName, customer, returnUrl }) {
  const yearly = cycle === "yearly";
  const body = {
    subscription_id: subscriptionId,
    customer_details: { customer_name: cfText(customer.name, 60, "Paytoken shop"), customer_email: customer.email, customer_phone: customer.phone },
    plan_details: {
      plan_name: cfText(planName, 40, "Paytoken plan"),
      plan_type: "PERIODIC",
      plan_amount: amount,
      plan_max_amount: amount,
      plan_interval_type: yearly ? "YEAR" : "MONTH",
      plan_intervals: 1,
      plan_currency: "INR",
      plan_note: "Paytoken QR ordering plan",
    },
    authorization_details: { authorization_amount: 1, authorization_amount_refund: true, payment_methods: ["upi", "enach", "card"] },
    subscription_meta: { return_url: returnUrl, notification_channel: ["SMS", "EMAIL"] },
    subscription_first_charge_time: firstCharge,
    subscription_expiry_time: new Date(Date.now() + 10 * 365 * 86400000).toISOString(),
  };
  const res = await fetch(`${base()}/subscriptions`, {
    method: "POST",
    headers: { ...headers(), "x-idempotency-key": subscriptionId.slice(-36) },
    body: JSON.stringify(body),
    cache: "no-store",
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(json?.message || `Cashfree could not create the AutoPay (${res.status})`);
  return { sessionId: String(json.subscription_session_id || ""), status: String(json.subscription_status || "INITIALIZED"), next: json.next_schedule_date || null };
}

export async function getSubscription(subscriptionId) {
  const res = await fetch(`${base()}/subscriptions/${encodeURIComponent(subscriptionId)}`, { headers: headers(), cache: "no-store" });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(json?.message || `Cashfree AutoPay check failed (${res.status})`);
  return { status: String(json.subscription_status || ""), next: json.next_schedule_date || null };
}

export async function cancelSubscription(subscriptionId) {
  const res = await fetch(`${base()}/subscriptions/${encodeURIComponent(subscriptionId)}/manage`, {
    method: "POST",
    headers: headers(),
    body: JSON.stringify({ subscription_id: subscriptionId, action: "CANCEL" }),
    cache: "no-store",
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(json?.message || `Cashfree could not cancel the AutoPay (${res.status})`);
  return String(json.subscription_status || "CANCELLED");
}
