import { NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { isUuid } from "@/lib/format";
import { clientHash } from "@/lib/secure";
import { isMobile, isPin, findWallet, checkPin, createWallet, startTopup, confirmTopup, bonusFor, makePass, readPass, walletHistory, TOPUP_MIN, TOPUP_MAX } from "@/lib/wallet";

export const dynamic = "force-dynamic";
const fail = (error, status = 400, code = "") => NextResponse.json({ error, ...(code ? { code } : {}) }, { status });
const NOT_READY = "The wallet isn't ready at this shop yet.";

// Slows down guessing from one network (on top of the 5-tries lock on each wallet).
const hits = new Map();
const tooFast = (key, max = 40) => {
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
  if (!shop || shop.suspended) return fail("Not found", 404);
  if (!shop.wallet_on) return fail("This shop doesn't have a wallet.", 404, "off");

  // The wallet as the customer sees it (never the phone code or PIN).
  const view = async (w, withPass = false) => ({
    exists: true, balance: w.balance, name: w.name || "", last4: w.last4, bonus: shop.wallet_bonus,
    history: await walletHistory(db, w.id),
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
  if (b.action === "view" || b.action === "topup") {
    const id = await readPass(db, b.pass);
    if (!id) return fail("Please enter your PIN again.", 401, "passExpired");
    const { data: w } = await db.from("wallets").select("id, shop_id, balance, name, last4").eq("id", id).eq("shop_id", shopId).maybeSingle();
    if (!w) return fail("Please enter your PIN again.", 401, "passExpired");
    if (b.action === "view") return NextResponse.json(await view(w));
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
    return NextResponse.json({ exists: !!w, locked: !!(w?.locked_until && new Date(w.locked_until) > new Date()), bonus: shop.wallet_bonus });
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
