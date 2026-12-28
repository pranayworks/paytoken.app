import { NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { isUuid } from "@/lib/format";
import { clientHash } from "@/lib/secure";
import { isMobile, isPin, findWallet, checkPin, createWallet, startTopup, confirmTopup, bonusFor, TOPUP_MIN, TOPUP_MAX } from "@/lib/wallet";

export const dynamic = "force-dynamic";
const fail = (error, status = 400, code = "") => NextResponse.json({ error, ...(code ? { code } : {}) }, { status });
const NOT_READY = "The wallet isn't ready at this shop yet.";

// Slows down PIN guessing from one network (on top of the 5-tries lock on each wallet).
const hits = new Map();
const tooFast = (key) => {
  const now = Date.now();
  const list = (hits.get(key) || []).filter((t) => now - t < 10 * 60000);
  list.push(now); hits.set(key, list);
  if (hits.size > 5000) hits.clear();
  return list.length > 30;
};

// POST { action, phone, pin, amount?, name?, topupId? }
//   balance → { balance }                     (phone + PIN)
//   topup   → starts a top-up (creates the wallet with this PIN the first time)
//   status  → { status, balance? } for a top-up (asks the gateway; credits once)
//   testpay → test-mode shops only: pretend the top-up was paid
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

  const phone = String(b.phone || "").replace(/\D/g, "").slice(-10);
  if (!isMobile(phone)) return fail("Please enter a valid 10-digit mobile number.", 400, "phone");
  if (!isPin(String(b.pin || ""))) return fail("Enter your 4-digit wallet PIN.", 400, "pin");
  const found = await findWallet(db, shopId, phone);
  if (found.error) return fail(found.error === "notReady" ? NOT_READY : "Something went wrong. Please try again.", found.error === "notReady" ? 503 : 500, found.error);
  let w = found.wallet;

  if (b.action === "balance") {
    if (!w) return NextResponse.json({ exists: false, balance: 0, bonus: shop.wallet_bonus });
    const bad = await checkPin(db, w, b.pin);
    if (bad) return fail(bad.error, bad.status, bad.code);
    return NextResponse.json({ exists: true, balance: w.balance, bonus: shop.wallet_bonus, name: w.name });
  }

  if (b.action === "topup") {
    const amount = Number(b.amount);
    if (!Number.isInteger(amount) || amount < TOPUP_MIN || amount > TOPUP_MAX) return fail(`Top up ₹${TOPUP_MIN} to ₹${TOPUP_MAX.toLocaleString("en-IN")}.`, 400, "amount");
    if (!w) {
      const made = await createWallet(db, shopId, phone, b.pin, b.name);
      if (made.error) return fail(made.error === "notReady" ? NOT_READY : "Could not create the wallet.", 500, made.error);
      w = made.wallet;
    } else {
      const bad = await checkPin(db, w, b.pin);
      if (bad) return fail(bad.error, bad.status, bad.code);
    }
    const site = (process.env.NEXT_PUBLIC_SITE_URL || new URL(req.url).origin).replace(/\/+$/, "");
    const r = await startTopup(db, { shop, wallet: w, amount, phone, site });
    if (r.error) return fail(r.error, r.status, r.code);
    return NextResponse.json({ ...r.ok, willGet: amount + bonusFor(amount, shop.wallet_bonus) });
  }

  return fail("Unknown action");
}
