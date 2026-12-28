import "server-only";
import { createHash, createHmac, randomBytes, scryptSync, timingSafeEqual } from "node:crypto";
import { serverSecret } from "@/lib/secrets";
import { createCashfreeOrder, cashfreeEnv } from "@/lib/cashfree";
import { payRoute, payStartFailed, cashfreeStatusFor, cashfreeRefundFor } from "@/lib/shopGateway";

// Prepaid wallet: each shop's own closed-loop balance. Phone numbers and PINs are stored only as one-way codes.
export const MAX_BALANCE = 10000;
export const TOPUP_MIN = 50;
export const TOPUP_MAX = 5000;
const MAX_BAD_PINS = 5;
const LOCK_MIN = 30;

export const isMobile = (p) => typeof p === "string" && /^[6-9]\d{9}$/.test(p);
export const isPin = (p) => typeof p === "string" && /^\d{4}$/.test(p);
export const bonusFor = (amount, pct) => Math.floor((amount * Math.max(0, Math.min(10, Number(pct) || 0))) / 100);

export async function phoneKey(db, shopId, phone) {
  const salt = await serverSecret(db, "wallet_salt", () => randomBytes(32).toString("hex"));
  if (!salt) return null;
  return createHash("sha256").update(`${salt}|wallet|${shopId}|${phone}`).digest("hex");
}

export function hashPin(pin) {
  const salt = randomBytes(16).toString("hex");
  return `s1$${salt}$${scryptSync(pin, salt, 32).toString("hex")}`;
}
function pinMatches(pin, stored) {
  const [v, salt, hex] = String(stored || "").split("$");
  if (v !== "s1" || !salt || !hex) return false;
  const a = scryptSync(pin, salt, 32), b = Buffer.from(hex, "hex");
  return a.length === b.length && timingSafeEqual(a, b);
}

export async function findWallet(db, shopId, phone) {
  const key = await phoneKey(db, shopId, phone);
  if (!key) return { error: "notReady" };
  const { data, error } = await db.from("wallets").select("id, shop_id, balance, pin_hash, bad_pins, locked_until, last4, name, created_at").eq("shop_id", shopId).eq("phone_key", key).maybeSingle();
  if (error) return { error: /wallets|schema cache|does not exist/i.test(error.message || "") ? "notReady" : "failed" };
  return { wallet: data || null, key };
}

// Checks the PIN; 5 wrong tries lock the wallet for 30 minutes.
// Returns null when OK, or { error, code, status }.
export async function checkPin(db, w, pin) {
  if (w.locked_until && new Date(w.locked_until) > new Date()) {
    return { error: "Too many wrong PINs. Try again in 30 minutes, or ask the shop.", code: "locked", status: 429 };
  }
  if (isPin(pin) && pinMatches(pin, w.pin_hash)) {
    if (w.bad_pins) await db.from("wallets").update({ bad_pins: 0, locked_until: null }).eq("id", w.id);
    return null;
  }
  const bad = (w.bad_pins || 0) + 1;
  const lock = bad >= MAX_BAD_PINS;
  await db.from("wallets").update({ bad_pins: lock ? 0 : bad, locked_until: lock ? new Date(Date.now() + LOCK_MIN * 60000).toISOString() : null }).eq("id", w.id);
  return lock
    ? { error: "Too many wrong PINs. Try again in 30 minutes, or ask the shop.", code: "locked", status: 429 }
    : { error: `Wrong PIN. ${MAX_BAD_PINS - bad} ${MAX_BAD_PINS - bad === 1 ? "try" : "tries"} left.`, code: "badPin", status: 401 };
}

export async function createWallet(db, shopId, phone, pin, name = "") {
  const key = await phoneKey(db, shopId, phone);
  if (!key) return { error: "notReady" };
  const { data, error } = await db.from("wallets").insert({ shop_id: shopId, phone_key: key, last4: phone.slice(-4), name: String(name || "").replace(/[\u0000-\u001f<>]/g, "").trim().slice(0, 40), pin_hash: hashPin(pin) })
    .select("id, shop_id, balance, pin_hash, bad_pins, locked_until, last4, name").single();
  if (error) {
    if (/duplicate|unique/i.test(error.message || "")) return findWallet(db, shopId, phone); // two taps at once
    return { error: "failed" };
  }
  return { wallet: data, key };
}

// Where top-up money can go. Closed loop: only the shop's OWN payment account (or test mode / Paytoken's own demo shop).
// Easy Split through Paytoken's account is not allowed for wallets.
export async function topupRoute(db, shop) {
  if (shop.payment_mode === "test") return { mode: "test" };
  if (shop.payment_mode !== "cashfree") return { error: "Wallet top-up needs online payments. Ask the shop to set them up." };
  const route = await payRoute(db, shop);
  if (route.down) return { error: "Online payment is not working at this shop right now. You can top up with cash at the counter." };
  if (!route.own && route.split) return { error: "Wallet top-up needs the shop's own Cashfree account. You can top up with cash at the counter." };
  return { mode: "cashfree", route };
}

export async function startTopup(db, { shop, wallet, amount, phone, site }) {
  const r = await topupRoute(db, shop);
  if (r.error) return { error: r.error, code: "payDown", status: 503 };
  const bonus = bonusFor(amount, shop.wallet_bonus);
  if (wallet.balance + amount + bonus > MAX_BALANCE) return { error: `A wallet can hold at most ₹${MAX_BALANCE.toLocaleString("en-IN")}.`, code: "tooMuch", status: 400 };
  const { data: t, error } = await db.from("wallet_topups").insert({ shop_id: shop.id, wallet_id: wallet.id, amount, bonus, mode: r.mode }).select("id, amount, bonus").single();
  if (error || !t) return { error: "Could not start the top-up.", code: "failed", status: 500 };
  if (r.mode === "test") return { ok: { topupId: t.id, mode: "test", amount, bonus } };
  try {
    const cf = await createCashfreeOrder({
      orderId: t.id, amountRupees: amount, phone, returnUrl: `${site}/s/${shop.id}?wallet=${t.id}`, notifyUrl: `${site}/api/cashfree/webhook`,
      creds: r.route.creds, split: null, note: `${shop.name || "Shop"} wallet top-up`.slice(0, 60),
    });
    return { ok: { topupId: t.id, mode: "cashfree", amount, bonus, paymentSessionId: cf.paymentSessionId, cashfreeEnv: cashfreeEnv() } };
  } catch (e) {
    await db.from("wallet_topups").update({ status: "failed" }).eq("id", t.id);
    await payStartFailed(db, r.route, e, shop.name);
    return { error: "Payment could not start. Please try again.", code: "failed", status: 502 };
  }
}

// Asks Cashfree whether the top-up money really arrived (amount checked), then credits the wallet once.
export async function confirmTopup(db, t) {
  if (!t) return { status: "missing" };
  if (t.status !== "awaiting" || t.mode !== "cashfree") return { status: t.status };
  const s = await cashfreeStatusFor(db, t.shop_id, t.id);
  if (["EXPIRED", "TERMINATED", "TERMINATION_REQUESTED"].includes(s.status)) {
    await db.from("wallet_topups").update({ status: "failed" }).eq("id", t.id).eq("status", "awaiting");
    return { status: "failed" };
  }
  if (s.status !== "PAID") return { status: "awaiting", gateway: s.status || "" };
  if (Math.round(s.amount * 100) !== t.amount * 100) throw new Error("Paid amount does not match the top-up");
  const { data, error } = await db.rpc("wallet_credit", { p_topup: t.id, p_ref: s.ref ? `CF-${s.ref}` : "CASHFREE" });
  if (error) throw error;
  return { status: "paid", balance: data?.balance };
}

// After the PIN is checked once, the phone gets a short "wallet open" pass (20 minutes) for balance, history
// and top-up, so the customer doesn't type the PIN again and again. Paying for an order always asks the PIN.
const PASS_MS = 20 * 60000;
async function passKey(db) { return serverSecret(db, "wallet_pass_key", () => randomBytes(32).toString("hex")); }
export async function makePass(db, walletId) {
  const key = await passKey(db); if (!key) return "";
  const exp = Date.now() + PASS_MS;
  const sig = createHmac("sha256", key).update(`${walletId}.${exp}`).digest("hex").slice(0, 32);
  return `${walletId}.${exp}.${sig}`;
}
export async function readPass(db, pass) {
  const [id, exp, sig] = String(pass || "").split(".");
  if (!id || !exp || !sig || Number(exp) < Date.now()) return null;
  const key = await passKey(db); if (!key) return null;
  const want = createHmac("sha256", key).update(`${id}.${exp}`).digest("hex").slice(0, 32);
  if (want.length !== sig.length || !timingSafeEqual(Buffer.from(want), Buffer.from(sig))) return null;
  return id;
}

// The customer's own history (last 15): top-ups, payments, refunds.
export async function walletHistory(db, walletId) {
  const { data } = await db.from("wallet_moves").select("kind, amount, bonus, balance_after, created_at").eq("wallet_id", walletId).order("created_at", { ascending: false }).limit(15);
  return data || [];
}

// Owner resets a forgotten PIN at the counter: the customer types the new PIN on the staff phone.
export async function resetPin(db, walletId, pin) {
  const { error } = await db.from("wallets").update({ pin_hash: hashPin(pin), bad_pins: 0, locked_until: null, updated_at: new Date().toISOString() }).eq("id", walletId);
  return !error;
}

// ── Money back ──────────────────────────────────────────────────────────────────────────────────────────
// What a refund would pay now: the refundable money (paid in, minus spent, no bonus), sent back to the UPI
// top-ups first (newest first, each never more than it brought in), the rest as cash at the counter.
export async function refundPlan(db, wallet) {
  const { data: r, error } = await db.rpc("wallet_refundable", { p_wallet: wallet.id });
  if (error || !r) return { error: "notReady" };
  const [{ data: tops }, { data: done }] = await Promise.all([
    db.from("wallet_topups").select("id, amount, mode, paid_at").eq("wallet_id", wallet.id).eq("status", "paid").order("paid_at", { ascending: false }).limit(50),
    db.from("wallet_refunds").select("parts").eq("wallet_id", wallet.id).eq("status", "done"),
  ]);
  const used = new Map();
  for (const d of done || []) for (const p of Array.isArray(d.parts) ? d.parts : []) if (p.topup_id && p.status !== "failed") used.set(p.topup_id, (used.get(p.topup_id) || 0) + Number(p.amount || 0));
  let left = r.refundable;
  const parts = [];
  const tooOld = Date.now() - 170 * 86400000; // Cashfree refunds only for recent payments
  for (const t of tops || []) {
    if (left <= 0) break;
    if (new Date(t.paid_at).getTime() < tooOld) continue;
    const room = t.amount - (used.get(t.id) || 0);
    if (room <= 0) continue;
    const take = Math.min(room, left);
    parts.push({ topup_id: t.id, amount: take, mode: t.mode });
    left -= take;
  }
  const upi = parts.reduce((n, p) => n + p.amount, 0);
  return { refundable: r.refundable, balance: r.balance, bonusLeft: r.bonus_left, upi, cash: r.refundable - upi, parts };
}

export async function openRefund(db, walletId) {
  const { data } = await db.from("wallet_refunds").select("id, amount, upi_amount, cash_amount, status, created_at").eq("wallet_id", walletId).eq("status", "requested").maybeSingle();
  return data || null;
}
export async function lastRefund(db, walletId) {
  const { data } = await db.from("wallet_refunds").select("id, amount, upi_amount, cash_amount, bonus_void, status, reason, created_at, decided_at").eq("wallet_id", walletId).order("created_at", { ascending: false }).limit(1);
  return data?.[0] || null;
}

// Approves a request: UPI parts refunded through Cashfree (a part that fails becomes cash), then the wallet is settled once.
export async function payRefund(db, shopId, req, wallet, me, cashInstead = false) {
  const plan = await refundPlan(db, wallet);
  if (plan.error) return { error: "The wallet needs database update 059. Ask Paytoken to run it." };
  const parts = [];
  let upi = 0;
  for (const [i, p] of plan.parts.entries()) {
    if (cashInstead) break;
    if (p.mode === "test") { parts.push({ ...p, status: "test", refund_id: "" }); upi += p.amount; continue; }
    const rid = `PTW${req.id.replace(/-/g, "").slice(0, 20)}${i}`;
    try {
      const r = await cashfreeRefundFor(db, shopId, p.topup_id, { amount: p.amount, refundId: rid, note: "Wallet money back" });
      parts.push({ ...p, status: r.status || "PENDING", refund_id: rid, ref: r.ref || "" }); upi += p.amount;
    } catch (e) {
      parts.push({ ...p, status: "failed", refund_id: rid, error: String(e?.message || "").slice(0, 120) });
    }
  }
  const cash = plan.refundable - upi;
  const { data, error } = await db.rpc("wallet_payout", { p_refund: req.id, p_amount: plan.refundable, p_upi: upi, p_cash: cash, p_parts: parts, p_by: me.user.id, p_by_name: me.user.email || "" });
  if (error || !data?.ok) return { error: data?.message || "Could not finish the refund." };
  return { ok: true, amount: plan.refundable, upi, cash, bonusVoid: data.bonus_void, failed: parts.filter((p) => p.status === "failed").length };
}

// ── Pay cash at the counter ─────────────────────────────────────────────────────────────────────────────
// The customer asks from the phone; it waits up to 6 hours for the owner/manager to tap "Cash received".
const COUNTER_HOURS = 6;
export async function openCounter(db, walletId) {
  const since = new Date(Date.now() - COUNTER_HOURS * 3600000).toISOString();
  const { data } = await db.from("wallet_topups").select("id, amount, bonus, created_at").eq("wallet_id", walletId).eq("mode", "counter").eq("status", "awaiting").gte("created_at", since).order("created_at", { ascending: false }).limit(1);
  return data?.[0] || null;
}
export async function counterRequests(db, shopId) {
  const since = new Date(Date.now() - COUNTER_HOURS * 3600000).toISOString();
  const { data } = await db.from("wallet_topups").select("id, wallet_id, amount, bonus, created_at").eq("shop_id", shopId).eq("mode", "counter").eq("status", "awaiting").gte("created_at", since).order("created_at").limit(50);
  return data || [];
}
// Owner taps "Cash received": claim the request once, then add amount + bonus to the wallet.
export async function acceptCounter(db, shopId, id, me) {
  const { data: claimed } = await db.from("wallet_topups").update({ status: "paid", paid_at: new Date().toISOString(), ref: `COUNTER ${String(me.name || "").slice(0, 40)}` })
    .eq("id", id).eq("shop_id", shopId).eq("mode", "counter").eq("status", "awaiting").select("id, wallet_id, amount, bonus");
  if (!claimed?.length) return { error: "This request is already done or cancelled.", status: 409 };
  const t = claimed[0];
  const { data, error } = await db.rpc("wallet_cash_topup", { p_wallet: t.wallet_id, p_amount: t.amount, p_bonus: t.bonus, p_by: me.id, p_by_name: me.name });
  if (error || !data?.ok) {
    await db.from("wallet_topups").update({ status: "awaiting", paid_at: null, ref: "" }).eq("id", t.id);
    return { error: data?.message || "Could not add the money.", status: 500 };
  }
  return { ok: true, balance: data.balance, amount: t.amount, bonus: t.bonus };
}

// Shop leaving / closing its wallet: give every customer their money back in one go.
// Wallets that can go fully back to UPI are refunded now; wallets with a cash part get a money-back request,
// so the counter hands the cash when the customer comes (they show in "Money-back requests").
export async function refundEveryone(db, shopId, me) {
  const { data: ws } = await db.from("wallets").select("id, balance, last4").eq("shop_id", shopId).gt("balance", 0).limit(2000);
  const out = { upiWallets: 0, upiAmount: 0, cashWallets: 0, cashAmount: 0, failed: 0 };
  for (const w of ws || []) {
    const plan = await refundPlan(db, w);
    if (plan.error || plan.refundable <= 0) continue;
    let req = await openRefund(db, w.id);
    if (!req) {
      const { data } = await db.from("wallet_refunds").insert({ shop_id: shopId, wallet_id: w.id, amount: plan.refundable, upi_amount: plan.upi, cash_amount: plan.cash, bonus_void: plan.bonusLeft }).select("id").single();
      req = data;
    }
    if (!req) { out.failed += 1; continue; }
    if (plan.cash > 0) { out.cashWallets += 1; out.cashAmount += plan.cash; continue; } // waits for the customer at the counter
    const r = await payRefund(db, shopId, req, w, me);
    if (r.error || r.cash > 0) { out.failed += r.error ? 1 : 0; if (r.cash > 0) { out.cashWallets += 1; out.cashAmount += r.cash; } }
    if (!r.error) { out.upiWallets += 1; out.upiAmount += r.upi; }
  }
  return out;
}

// What the team console shows for a shop's wallet.
export async function walletSummary(db, shopId) {
  const { data: ws, error } = await db.from("wallets").select("id, balance").eq("shop_id", shopId).limit(5000);
  if (error) return null;
  let owed = 0;
  for (const w of (ws || []).filter((x) => x.balance > 0)) { const { data: r } = await db.rpc("wallet_refundable", { p_wallet: w.id }); owed += Number(r?.refundable || 0); }
  const { count: requests } = await db.from("wallet_refunds").select("id", { count: "exact", head: true }).eq("shop_id", shopId).eq("status", "requested");
  return { wallets: (ws || []).length, held: (ws || []).reduce((n, w) => n + w.balance, 0), owed, requests: requests || 0 };
}
