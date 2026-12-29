import { NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { isUuid } from "@/lib/format";
import { clientHash } from "@/lib/secure";
import { isMobile, isPin, findWallet, checkPin, createWallet, startTopup, confirmTopup, bonusFor, makePass, readPass, walletHistory, refundPlan, openRefund, lastRefund, openCounter, TOPUP_MIN, TOPUP_MAX } from "@/lib/wallet";
import { staffPush } from "@/lib/orderAlert";
import { ownerWhatsApp } from "@/lib/ownerWa";

export const dynamic = "force-dynamic";
const fail = (error, status = 400, code = "") => NextResponse.json({ error, ...(code ? { code } : {}) }, { status });
const NOT_READY = "The wallet isn't ready at this shop yet.";

// Slows down guessing from one network (on top of the 5-tries lock on each wallet).
const hits = new Map();
const tooFast = (key, max = 400) => { // many customers share the shop Wi-Fi; PIN guessing is stopped per wallet (5 tries)
  const now = Date.now();
  const list = (hits.get(key) || []).filter((t) => now - t < 10 * 60000);
  list.push(now); hits.set(key, list);
  if (hits.size > 5000) hits.clear();
  return list.length > max;
};

// The customer's wallet, step by step:
//   lookup  { phone }               → { exists, locked }        is there a wallet on this number at this shop?
//   create  { phone, pin, name? }   → new wallet (₹0) + pass    first time: choose a PIN
//   open    { phone, pin }          → balance, history + pass   existing wallet: PIN once
//   view    { pass }                → balance, history          (refresh while the wallet is open)
//   topup   { pass, amount }        → starts a top-up payment
//   status  { topupId }             → { status, balance? }      after the payment page (asks the gateway; credits once)
//   testpay { topupId }             → test-mode shops only
export async function POST(req, { params }) {
  const { shopId } = await params;
  if (!isUuid(shopId)) return fail("Not found", 404);
  const db = supabaseAdmin();
  const b = await req.json().catch(() => ({}));
  if (tooFast(`${shopId}:${clientHash(req)}`)) return fail("Too many tries. Please wait a few minutes.", 429, "tooMany");

  const { data: shop, error: sErr } = await db.from("shops").select("id, name, owner_id, payment_mode, cf_vendor_id, cf_vendor_status, split_percent, wallet_on, wallet_bonus, suspended").eq("id", shopId).maybeSingle();
  if (sErr) return fail(NOT_READY, 503, "notReady");
  if (!shop) return fail("Not found", 404);
  // Wallet turned off, or the shop paused / leaving Paytoken: no new money in or out, but every customer can
  // still open their wallet and ask for their money back. Money is never stuck.
  const closed = !shop.wallet_on || shop.suspended;
  if (closed && !["lookup", "open", "view", "refundinfo", "refundask", "refundcancel", "status", "countercancel"].includes(b.action)) {
    return fail("This shop's wallet is closed. You can still open it and ask for your money back.", 403, "closed");
  }

  // The wallet as the customer sees it (never the phone code or PIN).
  const view = async (w, withPass = false) => ({
    exists: true, balance: w.balance, name: w.name || "", last4: w.last4, bonus: shop.wallet_bonus, closed,
    history: await walletHistory(db, w.id),
    refund: await lastRefund(db, w.id).catch(() => null), // the latest money-back request (open, done or refused)
    counter: await openCounter(db, w.id).catch(() => null), // "pay cash at the counter" waiting for the owner
    ...(withPass ? { pass: await makePass(db, w.id) } : {}),
  });

  if (b.action === "status" || b.action === "testpay") {
    if (!isUuid(b.topupId)) return fail("Invalid request");
    const { data: t } = await db.from("wallet_topups").select("id, shop_id, wallet_id, amount, bonus, mode, status").eq("id", b.topupId).eq("shop_id", shopId).maybeSingle();
    if (!t) return fail("Top-up not found", 404);
    if (b.action === "testpay") {
      if (t.mode !== "test" || shop.payment_mode !== "test") return fail("Not a test top-up", 400);
      const { data, error } = await db.rpc("wallet_credit", { p_topup: t.id, p_ref: "TEST" });
      if (error || !data?.ok) return fail("Could not add the money.", 500);
      return NextResponse.json({ status: "paid", balance: data.balance, amount: t.amount, bonus: t.bonus });
    }
    try {
      const r = await confirmTopup(db, t);
      let balance = r.balance;
      if (r.status === "paid" && balance == null) balance = (await db.from("wallets").select("balance").eq("id", t.wallet_id).maybeSingle()).data?.balance;
      return NextResponse.json({ status: r.status, balance, amount: t.amount, bonus: t.bonus });
    } catch { return fail("Couldn't check the payment. Please try again.", 502); }
  }

  // Wallet already open on this phone (pass from the PIN step).
  if (["view", "topup", "refundinfo", "refundask", "refundcancel", "counterask", "countercancel"].includes(b.action)) {
    const id = await readPass(db, b.pass);
    if (!id) return fail("Please enter your PIN again.", 401, "passExpired");
    const { data: w } = await db.from("wallets").select("id, shop_id, balance, name, last4").eq("id", id).eq("shop_id", shopId).maybeSingle();
    if (!w) return fail("Please enter your PIN again.", 401, "passExpired");
    if (b.action === "view") return NextResponse.json(await view(w));
    // Money back: what they'd get, ask for it, or cancel the request.
    if (b.action === "refundinfo") {
      const plan = await refundPlan(db, w);
      if (plan.error) return fail("Money back isn't ready at this shop yet.", 503, "notReady");
      return NextResponse.json({ refundable: plan.refundable, upi: plan.upi, cash: plan.cash, bonusLeft: plan.bonusLeft, balance: plan.balance, open: await openRefund(db, w.id) });
    }
    if (b.action === "refundask") {
      const plan = await refundPlan(db, w);
      if (plan.error) return fail("Money back isn't ready at this shop yet.", 503, "notReady");
      if (plan.refundable <= 0) return fail("There's no money to give back (only bonus or spent money is left).", 400, "nothing");
      const { data: req, error } = await db.from("wallet_refunds").insert({ shop_id: shopId, wallet_id: w.id, amount: plan.refundable, upi_amount: plan.upi, cash_amount: plan.cash, bonus_void: plan.bonusLeft }).select("id").single();
      if (error) return fail(/one_open|duplicate/i.test(error.message || "") ? "You already asked. The shop will reply soon." : "Could not send the request.", 409, "already");
      await staffPush(db, shopId, { title: `👛 Wallet money back: ₹${plan.refundable}`, body: `Customer ••${w.last4}${w.name ? ` (${w.name})` : ""} asked for their wallet money back. Open Settings → Prepaid wallet.`, url: `/dashboard/${shopId}/settings#wallet`, tag: `wr-${req.id}` }).catch(() => {});
      await ownerWhatsApp(db, shopId, `👛 Wallet money back: customer ••${w.last4} asked for ₹${plan.refundable}. Approve or reject in Paytoken → Settings → Prepaid wallet.`);
      return NextResponse.json({ ok: true, ...(await view(w)) });
    }
    // "I'll pay cash at the counter": the owner gets an alert and adds it when the cash is handed over.
    if (b.action === "counterask") {
      if (await openRefund(db, w.id)) return fail("You asked for your money back. Cancel that request to add money.", 409, "refundOpen");
      if (await openCounter(db, w.id)) return fail("You already have a cash request waiting. Pay at the counter, or cancel it.", 409, "counterOpen");
      const amount = Number(b.amount);
      if (!Number.isInteger(amount) || amount < 10 || amount > TOPUP_MAX) return fail(`Add ₹10 to ₹${TOPUP_MAX.toLocaleString("en-IN")}.`, 400, "amount");
      const bonus = bonusFor(amount, shop.wallet_bonus);
      if (w.balance + amount + bonus > 10000) return fail("A wallet can hold at most ₹10,000.", 400, "tooMuch");
      const { data: t, error } = await db.from("wallet_topups").insert({ shop_id: shopId, wallet_id: w.id, amount, bonus, mode: "counter" }).select("id").single();
      if (error || !t) return fail(/mode_check|amount_check/.test(error?.message || "") ? "Cash requests need database update 059." : "Could not send the request.", 500);
      await staffPush(db, shopId, { title: `💵 Wallet cash: ₹${amount} at the counter`, body: `Customer ••${w.last4}${w.name ? ` (${w.name})` : ""} will pay ₹${amount} cash. Tap "Cash received" when you get it.`, url: `/dashboard/${shopId}/kot`, tag: `wc-${t.id}` }).catch(() => {});
      return NextResponse.json({ ok: true, ...(await view(w)) });
    }
    if (b.action === "countercancel") {
      await db.from("wallet_topups").update({ status: "failed" }).eq("wallet_id", w.id).eq("mode", "counter").eq("status", "awaiting");
      return NextResponse.json({ ok: true, ...(await view(w)) });
    }
    if (b.action === "refundcancel") {
      await db.from("wallet_refunds").update({ status: "cancelled", decided_at: new Date().toISOString() }).eq("wallet_id", w.id).eq("status", "requested");
      return NextResponse.json({ ok: true, ...(await view(w)) });
    }
    if (await openRefund(db, w.id)) return fail("You asked for your money back. Cancel that request to add money.", 409, "refundOpen");
    const amount = Number(b.amount);
    if (!Number.isInteger(amount) || amount < TOPUP_MIN || amount > TOPUP_MAX) return fail(`Top up ₹${TOPUP_MIN} to ₹${TOPUP_MAX.toLocaleString("en-IN")}.`, 400, "amount");
    const phone = String(b.phone || "").replace(/\D/g, "").slice(-10);
    if (!isMobile(phone)) return fail("Please enter a valid 10-digit mobile number.", 400, "phone"); // Cashfree needs the customer's number
    const site = (process.env.NEXT_PUBLIC_SITE_URL || new URL(req.url).origin).replace(/\/+$/, "");
    const r = await startTopup(db, { shop, wallet: w, amount, phone, site });
    if (r.error) return fail(r.error, r.status, r.code);
    return NextResponse.json({ ...r.ok, willGet: amount + bonusFor(amount, shop.wallet_bonus) });
  }

  const phone = String(b.phone || "").replace(/\D/g, "").slice(-10);
  if (!isMobile(phone)) return fail("Please enter a valid 10-digit mobile number.", 400, "phone");
  const found = await findWallet(db, shopId, phone);
  if (found.error) return fail(found.error === "notReady" ? NOT_READY : "Something went wrong. Please try again.", found.error === "notReady" ? 503 : 500, found.error);
  const w = found.wallet;

  if (b.action === "lookup") {
    if (!w && closed) return fail("This shop's wallet is closed.", 403, "closed");
    return NextResponse.json({ exists: !!w, closed, since: w?.created_at || null, locked: !!(w?.locked_until && new Date(w.locked_until) > new Date()), bonus: shop.wallet_bonus });
  }

  if (b.action === "create") {
    if (w) return fail("This number already has a wallet here. Enter its PIN.", 409, "exists");
    if (!isPin(String(b.pin || ""))) return fail("Choose a 4-digit PIN.", 400, "pin");
    if (/^(\d)\1{3}$|^(1234|4321|0123|9876)$/.test(String(b.pin))) return fail("Choose a harder PIN (not 1111 or 1234).", 400, "weakPin");
    const made = await createWallet(db, shopId, phone, String(b.pin), b.name);
    if (made.error) return fail(made.error === "notReady" ? NOT_READY : "Could not create the wallet.", 500, made.error);
    return NextResponse.json(await view(made.wallet, true));
  }

  if (b.action === "open") {
    if (!w) return fail("No wallet on this number yet.", 404, "noWallet");
    if (!isPin(String(b.pin || ""))) return fail("Enter your 4-digit PIN.", 400, "pin");
    const bad = await checkPin(db, w, String(b.pin));
    if (bad) return fail(bad.error, bad.status, bad.code);
    return NextResponse.json(await view(w, true));
  }

  return fail("Unknown action");
}
