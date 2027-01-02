import "server-only";
import { randomUUID } from "node:crypto";
import { checkCashfreeKeys, getCashfreeOrder, refundCashfreeOrder, getCashfreeRefund, getSettlements, cashfreeConfigured, cashfreeEnv, createCashfreeOrder, upiLinks } from "@/lib/cashfree";
import { lockSecret, openSecret } from "@/lib/secretBox";
import { logActivity } from "@/lib/activity";
import { teamEmail, sendTeamEmail } from "@/lib/teamEmail";
import { ownerPaymentsAlert, ownerAlertFor } from "@/lib/ownerAlerts";

// A shop's own Cashfree account: customers' money goes straight to the shop's bank, never through Paytoken.
// Saved in shop_gateways (database update 030), which only the server can read. The secret is locked (lib/secretBox).

export const ISSUE_TEXT = {
  keys: "Cashfree did not accept the saved keys. The keys may be wrong, or they were changed in Cashfree.",
  account: "Cashfree has stopped payments on this account (KYC pending, account not live, or a hold). Only Cashfree can fix this.",
  whitelist: "Cashfree is blocking payments from the Paytoken website. In Cashfree → Developers → Whitelisting, add the website paytoken-app.vercel.app.",
  cashfree: "Cashfree is not responding right now. Payments will come back on their own when it does.",
  upi: "Cashfree accepts payments on this account, but UPI is not switched on for it. Ask Cashfree to enable UPI (Payment methods) on this account.",
  notConnected: "This shop's own Cashfree account is not connected.",
};
const RECHECK_MS = 10 * 60 * 1000; // a broken account is tried again at most every 10 minutes

export const isTeamOwner = (ownerId) =>
  !!ownerId && (process.env.PLATFORM_ADMIN_IDS || "").split(",").map((x) => x.trim()).filter(Boolean).includes(ownerId);

export async function getGateway(db, shopId) {
  const { data, error } = await db.from("shop_gateways").select("*").eq("shop_id", shopId).maybeSingle();
  if (error) return null; // database update 030 not run yet: no shop has its own account
  return data || null;
}

export function credsOf(row) {
  return { id: row.client_id, secret: openSecret(row.secret_enc) };
}

export function maskId(id) {
  const s = String(id || "");
  return s.length <= 8 ? s : `${s.slice(0, 4)}…${s.slice(-4)}`;
}

// The checks before saving keys (owner Settings and the team's admin console use the same ones).
// Returns { error, code } when the keys can't be saved, or null.
export function keysProblem(clientId, clientSecret) {
  if (!/^[A-Za-z0-9_\-.]{6,120}$/.test(clientId)) return { error: "Please paste the App ID (Client ID) from Cashfree.", code: "badId" };
  if (!/^[A-Za-z0-9_\-.]{10,200}$/.test(clientSecret)) return { error: "Please paste the Secret Key from Cashfree.", code: "badSecret" };
  if (process.env.CASHFREE_ENV === "production" && /^TEST/i.test(clientId)) return { error: "These are Cashfree TEST keys. Please copy the LIVE (Production) keys.", code: "testKeys" };
  return null;
}
export const SAVE_FAIL = {
  db: "Run the latest database update (030) first.",
  keys: "Cashfree did not accept these keys. Please copy the LIVE App ID and Secret Key again.",
  account: "Cashfree accepted the keys, but this account can't take payments yet (KYC or activation pending). Finish it in Cashfree, then try again.",
  cashfree: "Could not reach Cashfree right now. Please try again in a few minutes.",
};

// Saves (or replaces) a shop's keys after Cashfree accepts them.
export async function saveGateway(db, shopId, { clientId, clientSecret }, userId) {
  const check = await checkCashfreeKeys({ id: clientId, secret: clientSecret });
  if (!check.ok) return { ok: false, issue: check.issue };
  const now = new Date().toISOString();
  const row = {
    shop_id: shopId, provider: "cashfree", env: cashfreeEnv(), client_id: clientId, secret_enc: lockSecret(clientSecret),
    secret_last4: clientSecret.slice(-4), status: "ok", issue: "", checked_at: now, ok_at: now, down_since: null, updated_at: now, updated_by: userId || null,
  };
  const { error } = await db.from("shop_gateways").upsert(row, { onConflict: "shop_id" });
  if (error) return { ok: false, issue: "db", message: error.message };
  return { ok: true };
}

// Cashfree won't give this account direct UPI app links / QR ("S2S"). Remembered on the shop's gateway row, so
// phones skip asking for them (saves a slow round trip) and go straight to Cashfree's payment page.
export const S2S_OFF = "s2s_off";
export async function setUpiDirect(db, shopId, on) {
  try {
    const row = await getGateway(db, shopId);
    if (!row) return;
    if (!on && row.status === "ok" && row.detail !== S2S_OFF) await db.from("shop_gateways").update({ detail: S2S_OFF }).eq("shop_id", shopId);
    if (on && row.detail === S2S_OFF) await db.from("shop_gateways").update({ detail: "" }).eq("shop_id", shopId);
  } catch { /* only a speed-up */ }
}
export async function upiDirectOff(db, shopId) {
  try { return (await getGateway(db, shopId))?.detail === S2S_OFF; } catch { return false; }
}

// A stop caused only by Cashfree refusing the direct UPI app / QR extra ("POST/orders/pay is not enabled").
// That never stops real payments (customers pay on Cashfree's page), so such a stop is ignored and cleared.
export const falseStop = (row) => row?.status === "down" && (row.issue === "upi" || row.issue === "s2s" || /orders\/pay|orders\/sessions/i.test(row.detail || ""));

// Records the result of a check or a payment attempt. Tells the team the moment a shop's payments stop.
export async function markGateway(db, row, ok, issue = "", shopName = "", detail = "") {
  const now = new Date().toISOString();
  const was = row.status;
  const wasIssue = row.issue;
  const patch = ok
    ? { status: "ok", issue: "", checked_at: now, ok_at: now, down_since: null }
    : { status: "down", issue, checked_at: now, down_since: row.down_since || now };
  const { error: upErr } = await db.from("shop_gateways").update({ ...patch, detail: ok ? (row.detail === S2S_OFF ? S2S_OFF : "") : String(detail || "").slice(0, 200) }).eq("shop_id", row.shop_id);
  if (upErr) await db.from("shop_gateways").update(patch).eq("shop_id", row.shop_id); // before database update 055 (no detail column)
  if (!ok) console.error("online payments down", { shop: row.shop_id, issue, detail }); // shows in the error monitor
  Object.assign(row, patch);
  if (!ok && was !== "down") {
    await logActivity(db, null, { action: "Online payments stopped", type: "client", id: row.shop_id, name: shopName, details: ISSUE_TEXT[issue] || issue });
    await sendTeamEmail({
      subject: `⚠ Online payments stopped: ${shopName || "a shop"}`,
      key: `gw-down-${row.shop_id}-${row.down_since}`,
      html: teamEmail({ title: `Online payments stopped at ${shopName || "a shop"}`, tone: "bad", shopId: row.shop_id,
        lines: [ISSUE_TEXT[issue] || issue, ...(detail ? [`Cashfree said: "${String(detail).slice(0, 200)}"`] : []), "Customers can still order and pay at the counter. The shop owner sees what to do in their dashboard.", "Paytoken checks again every 10 minutes and turns online payments back on by itself when Cashfree accepts them."] }),
    });
    // The owner hears it too (email + phone notification + WhatsApp), with what to do.
    await ownerPaymentsAlert(db, row.shop_id, shopName, "down", issue).catch(() => {});
  } else if (ok && was === "down") {
    await logActivity(db, null, { action: "Online payments working again", type: "client", id: row.shop_id, name: shopName, details: "" });
    await sendTeamEmail({
      subject: `✅ Online payments working again: ${shopName || "a shop"}`,
      key: `gw-up-${row.shop_id}-${now}`,
      html: teamEmail({ title: `Online payments are working again at ${shopName || "a shop"}`, tone: "ok", shopId: row.shop_id, lines: ["Cashfree is accepting payments again. Customers can pay by UPI."] }),
    }).catch(() => {});
    // Tell the owner it's fixed, but only if they were told it stopped (not after a short Cashfree hiccup).
    if (ownerAlertFor(wasIssue)) await ownerPaymentsAlert(db, row.shop_id, shopName, "up").catch(() => {});
  }
  return row;
}

export async function recheck(db, row, shopName = "") {
  let res;
  try { res = await checkCashfreeKeys(credsOf(row)); } catch { res = { ok: false, issue: "keys" }; } // a secret that can't be opened must be pasted again
  return markGateway(db, row, res.ok, res.issue, shopName, res.detail);
}

// Which Cashfree account takes this shop's online payment right now.
//  { creds, own: true }            the shop's own account (money straight to the shop)
//  { creds: null, split }           Paytoken's account with Easy Split to the shop's bank, or Paytoken's own demo shop
//  { down: true, issue }            online payment is off: customers pay at the counter
export async function payRoute(db, shop) {
  const row = await getGateway(db, shop.id);
  if (row) {
    if (falseStop(row)) await recheck(db, row, shop.name); // stopped only for the UPI app / QR extra: not a real stop
    if (row.status === "down") {
      const age = Date.now() - new Date(row.checked_at || 0).getTime();
      if (age < RECHECK_MS) return { down: true, issue: row.issue || "cashfree", row };
      await recheck(db, row, shop.name);
      if (row.status === "down") return { down: true, issue: row.issue, row };
    }
    try { return { creds: credsOf(row), own: true, row }; } catch { await markGateway(db, row, false, "keys", shop.name); return { down: true, issue: "keys", row }; }
  }
  if (!cashfreeConfigured()) return { down: true, issue: "cashfree", notSetUp: true };
  const split = shop.cf_vendor_id && shop.cf_vendor_status === "ACTIVE" ? { vendorId: shop.cf_vendor_id, percent: Number(shop.split_percent) } : null;
  // Customers' money must never stay in Paytoken's account: only Easy Split shops or Paytoken's own demo shop use it.
  if (!split && !isTeamOwner(shop.owner_id)) return { down: true, issue: "notConnected" };
  return { creds: null, split };
}

// After a payment could not start: if the shop's own account refused, mark it down.
// Returns true when online payment is now off for this shop.
export async function payStartFailed(db, route, err, shopName = "") {
  if (!route?.own || !route.row) return false;
  const issue = err?.issue || "cashfree";
  if (issue === "s2s" || issue === "upi") return false; // Cashfree's UPI app / QR extra not allowed: checkout still works
  if (issue === "cashfree" && !(err?.status >= 500 || !err?.status)) return false;
  await markGateway(db, route.row, false, issue, shopName, err?.detail || err?.message || "");
  return true;
}

// Real status of a payment, asked from whichever account took it. Tries the shop's own account first,
// then Paytoken's (a payment started before the shop connected its own account, or the other way round).
export async function cashfreeStatusFor(db, shopId, id) {
  const row = shopId ? await getGateway(db, shopId) : null;
  const tries = [];
  if (row) { try { tries.push(credsOf(row)); } catch {} }
  if (cashfreeConfigured()) tries.push(null);
  let lastErr = new Error("No Cashfree account to ask");
  for (const creds of tries) {
    try { return await getCashfreeOrder(id, creds); } catch (e) { lastErr = e; }
  }
  throw lastErr;
}

// Payment attempts / a fresh payment session, asked on the same account that made the order.
export async function cashfreeAskFor(db, shopId, fn) {
  const row = shopId ? await getGateway(db, shopId) : null;
  const tries = [];
  if (row) { try { tries.push(credsOf(row)); } catch {} }
  if (cashfreeConfigured()) tries.push(null);
  let lastErr = new Error("No Cashfree account to ask");
  for (const creds of tries) { try { return await fn(creds); } catch (e) { lastErr = e; } }
  throw lastErr;
}

// Refund on whichever account took the payment: the shop's own Cashfree first, then Paytoken's (team demo shop).
export async function cashfreeRefundFor(db, shopId, orderId, opts) {
  const row = shopId ? await getGateway(db, shopId) : null;
  const tries = [];
  if (row) { try { tries.push(credsOf(row)); } catch {} }
  if (cashfreeConfigured()) tries.push(null);
  let lastErr = new Error("No Cashfree account to refund from");
  for (const creds of tries) {
    try { return await refundCashfreeOrder(orderId, opts, creds); } catch (e) { lastErr = e; }
  }
  throw lastErr;
}

export async function cashfreeRefundStatusFor(db, shopId, orderId, refundId) {
  const row = shopId ? await getGateway(db, shopId) : null;
  const tries = [];
  if (row) { try { tries.push(credsOf(row)); } catch {} }
  if (cashfreeConfigured()) tries.push(null);
  let lastErr = new Error("No Cashfree account to ask");
  for (const creds of tries) {
    try { return await getCashfreeRefund(orderId, refundId, creds); } catch (e) { lastErr = e; }
  }
  throw lastErr;
}

// The shop's own Cashfree settlements (money sent to its bank). null if it has no own account connected.
export async function shopSettlements(db, shopId, fromIso, toIso) {
  const row = await getGateway(db, shopId);
  if (!row) return null;
  return getSettlements(credsOf(row), fromIso, toIso);
}

// Is online payment off at this shop? (for the menu page, so customers are sent to the counter)
export async function onlinePayDown(db, shop) {
  if (shop.payment_mode !== "cashfree") return false;
  const row = await getGateway(db, shop.id);
  if (row) return row.status === "down" && !falseStop(row); // see falseStop
  const split = shop.cf_vendor_id && shop.cf_vendor_status === "ACTIVE";
  return !cashfreeConfigured() || (!split && !isTeamOwner(shop.owner_id));
}

// Full check that a shop can really take UPI payments, without charging anyone:
//  1) Cashfree accepts the keys, 2) Cashfree lets this account create a payment (a ₹1 order nobody pays;
//     this is where "account not live", KYC holds and website whitelisting show up), 3) UPI is switched on for it.
// Returns { ok, steps: [{ key, ok, detail }], issue, detail } and records the result for the shop.
export async function deepCheck(db, row, shop) {
  const steps = [];
  let creds;
  try { creds = credsOf(row); } catch { steps.push({ key: "keys", ok: false, detail: "The saved secret key can't be opened. Please paste the keys again." }); return finish(db, row, shop, steps, "keys"); }
  const k = await checkCashfreeKeys(creds);
  steps.push({ key: "keys", ok: k.ok, detail: k.ok ? "" : k.detail || "" });
  if (!k.ok) return finish(db, row, shop, steps, k.issue, k.detail);
  const site = (process.env.NEXT_PUBLIC_SITE_URL || "https://paytoken-app.vercel.app").replace(/\/+$/, "");
  let session;
  try {
    const cf = await createCashfreeOrder({
      orderId: randomUUID(), amountRupees: 1, phone: /^[6-9]\d{9}$/.test(shop?.owner_phone || "") ? shop.owner_phone : "9999999999",
      returnUrl: `${site}/`, creds, note: "Paytoken payment check (not a real order, nobody pays it)",
    });
    session = cf.paymentSessionId;
    steps.push({ key: "orders", ok: true, detail: "" });
  } catch (e) {
    steps.push({ key: "orders", ok: false, detail: e?.detail || e?.message || "" });
    return finish(db, row, shop, steps, e?.issue === "keys" ? "keys" : e?.issue && e.issue !== "cashfree" ? e.issue : (e?.status >= 500 || !e?.status) ? "cashfree" : "account", e?.detail || e?.message);
  }
  try {
    await upiLinks(session);
    steps.push({ key: "upi", ok: true, detail: "" });
    await setUpiDirect(db, row.shop_id, true); row.detail = "";
  } catch (e) {
    // Some Cashfree accounts aren't allowed "S2S" UPI app links (Cashfree's own choice). Payments still work:
    // customers pay on Cashfree's page instead. So this is only a note, never a reason to switch payments off.
    steps.push({ key: "upi", ok: true, warn: String(e?.message || "UPI app links not allowed").slice(0, 200) });
    if (e?.issue === "s2s" || e?.issue === "account") { row.detail = S2S_OFF; await setUpiDirect(db, row.shop_id, false); }
  }
  return finish(db, row, shop, steps, "");
}

async function finish(db, row, shop, steps, issue, detail = "") {
  const ok = steps.every((x) => x.ok);
  await markGateway(db, row, ok, issue || "", shop?.name || "", detail);
  return { ok, steps, issue: ok ? "" : issue, detail: ok ? "" : String(detail || "").slice(0, 200) };
}
