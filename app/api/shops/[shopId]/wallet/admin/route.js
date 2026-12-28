import { NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { isUuid } from "@/lib/format";
import { shopUser } from "@/lib/accounts";
import { logActivity } from "@/lib/activity";
import { isMobile, isPin, findWallet, createWallet, bonusFor, topupRoute, walletHistory, resetPin, MAX_BALANCE } from "@/lib/wallet";

export const dynamic = "force-dynamic";
const fail = (error, status = 400, code = "") => NextResponse.json({ error, ...(code ? { code } : {}) }, { status });
const NOT_READY = "The wallet needs database update 058. Ask Paytoken to run it.";
const COLS = "id, name, owner_id, payment_mode, cf_vendor_id, cf_vendor_status, split_percent, wallet_on, wallet_bonus";
const who = (u) => (u?.email?.endsWith("@staff.paytoken.app") ? `📱 ${u.email.split("@")[0]}` : u?.email || "");

// GET → settings, totals, wallets (last 4 digits only) and recent money moves. Owner or manager.
export async function GET(req, { params }) {
  const { shopId } = await params;
  if (!isUuid(shopId)) return fail("Not found", 404);
  const db = supabaseAdmin();
  const me = await shopUser(req, db, shopId, COLS).catch(() => null);
  if (!me) return fail("Please sign in again.", 401);
  if (!["owner", "manager"].includes(me.role)) return fail("Only the owner or manager can see wallets.", 403);
  if (me.shop.wallet_on === undefined) return fail(NOT_READY, 503, "notReady");
  const [{ data: wallets, error }, { data: moves }] = await Promise.all([
    db.from("wallets").select("id, last4, name, balance, updated_at").eq("shop_id", shopId).order("updated_at", { ascending: false }).limit(300),
    db.from("wallet_moves").select("kind, amount, bonus, balance_after, by_name, created_at, wallet_id").eq("shop_id", shopId).order("created_at", { ascending: false }).limit(60),
  ]);
  if (error) return fail(NOT_READY, 503, "notReady");
  const byId = new Map((wallets || []).map((w) => [w.id, w]));
  const online = await topupRoute(db, me.shop).catch(() => ({ error: "x" }));
  return NextResponse.json({
    on: me.shop.wallet_on, bonus: me.shop.wallet_bonus, canEdit: me.role === "owner",
    onlineTopup: !online.error, onlineWhy: online.error || "",
    totals: { wallets: (wallets || []).length, balance: (wallets || []).reduce((n, w) => n + w.balance, 0) },
    wallets: (wallets || []).map(({ id, ...w }) => ({ ...w, key: id.slice(0, 8) })),
    moves: (moves || []).map((m) => ({ ...m, last4: byId.get(m.wallet_id)?.last4 || "", wallet_id: undefined })),
  });
}

// POST { action: "settings", on, bonus }                 owner only
// POST { action: "cash", phone, amount, pin?, name? }    owner or manager: cash given at the counter goes into the wallet
//      (a new wallet needs the customer to type their own 4-digit PIN on this phone)
export async function POST(req, { params }) {
  const { shopId } = await params;
  if (!isUuid(shopId)) return fail("Not found", 404);
  const db = supabaseAdmin();
  const me = await shopUser(req, db, shopId, COLS).catch(() => null);
  if (!me) return fail("Please sign in again.", 401);
  const b = await req.json().catch(() => ({}));

  if (b.action === "settings") {
    if (me.role !== "owner") return fail("Only the owner can change wallet settings.", 403);
    const patch = {};
    if (typeof b.on === "boolean") patch.wallet_on = b.on;
    if (b.bonus !== undefined) {
      const n = Number(b.bonus);
      if (!Number.isInteger(n) || n < 0 || n > 10) return fail("Bonus must be 0 to 10%.");
      patch.wallet_bonus = n;
    }
    if (!Object.keys(patch).length) return fail("Nothing to change");
    const { error } = await db.from("shops").update(patch).eq("id", shopId);
    if (error) return fail(/wallet_/.test(error.message || "") ? NOT_READY : "Could not save. Please try again.", 503);
    await logActivity(db, null, { action: patch.wallet_on === true ? "Shop turned wallet on" : patch.wallet_on === false ? "Shop turned wallet off" : "Shop changed wallet bonus", type: "client", id: shopId, name: me.shop.name, details: patch.wallet_bonus !== undefined ? `${patch.wallet_bonus}%` : "" }).catch(() => {});
    return NextResponse.json({ ok: true, ...patch });
  }

  // Find one customer's wallet by their mobile number: balance, name and history.
  if (b.action === "find") {
    if (!["owner", "manager"].includes(me.role)) return fail("Only the owner or manager can see wallets.", 403);
    const phone = String(b.phone || "").replace(/\D/g, "").slice(-10);
    if (!isMobile(phone)) return fail("Enter the customer's 10-digit mobile number.", 400, "phone");
    const found = await findWallet(db, shopId, phone);
    if (found.error) return fail(NOT_READY, 503, "notReady");
    if (!found.wallet) return NextResponse.json({ exists: false, last4: phone.slice(-4) });
    const w = found.wallet;
    return NextResponse.json({ exists: true, last4: w.last4, name: w.name, balance: w.balance,
      locked: !!(w.locked_until && new Date(w.locked_until) > new Date()), history: await walletHistory(db, w.id) });
  }

  // Forgot PIN: the customer stands at the counter and types a NEW PIN on this phone (the shop checks it's really them).
  if (b.action === "resetpin") {
    if (!["owner", "manager"].includes(me.role)) return fail("Only the owner or manager can reset a PIN.", 403);
    const phone = String(b.phone || "").replace(/\D/g, "").slice(-10);
    const pin = String(b.pin || "");
    if (!isMobile(phone)) return fail("Enter the customer's 10-digit mobile number.", 400, "phone");
    if (!isPin(pin)) return fail("Ask the customer to type a new 4-digit PIN.", 400, "pin");
    const found = await findWallet(db, shopId, phone);
    if (found.error) return fail(NOT_READY, 503, "notReady");
    if (!found.wallet) return fail("No wallet on this number.", 404, "noWallet");
    if (!(await resetPin(db, found.wallet.id, pin))) return fail("Could not reset the PIN.", 500);
    await logActivity(db, null, { action: "Wallet PIN reset", type: "client", id: shopId, name: me.shop.name, details: `••${found.wallet.last4} by ${who(me.user)}` }).catch(() => {});
    return NextResponse.json({ ok: true, last4: found.wallet.last4 });
  }

  if (b.action === "cash") {
    if (!["owner", "manager"].includes(me.role)) return fail("Only the owner or manager can add cash to a wallet.", 403);
    if (!me.shop.wallet_on) return fail("Turn the wallet on first.");
    const phone = String(b.phone || "").replace(/\D/g, "").slice(-10);
    const amount = Number(b.amount);
    if (!isMobile(phone)) return fail("Enter the customer's 10-digit mobile number.", 400, "phone");
    if (!Number.isInteger(amount) || amount < 10 || amount > 5000) return fail("Amount must be ₹10 to ₹5,000.", 400, "amount");
    const found = await findWallet(db, shopId, phone);
    if (found.error) return fail(NOT_READY, 503, "notReady");
    let w = found.wallet;
    if (!w) {
      if (!isPin(String(b.pin || ""))) return fail("New wallet: ask the customer to type a 4-digit PIN.", 400, "needPin");
      const made = await createWallet(db, shopId, phone, String(b.pin), b.name);
      if (made.error) return fail("Could not create the wallet.", 500);
      w = made.wallet;
    }
    const bonus = bonusFor(amount, me.shop.wallet_bonus);
    if (w.balance + amount + bonus > MAX_BALANCE) return fail(`A wallet can hold at most ₹${MAX_BALANCE.toLocaleString("en-IN")}.`);
    const { data, error } = await db.rpc("wallet_cash_topup", { p_wallet: w.id, p_amount: amount, p_bonus: bonus, p_by: me.user.id, p_by_name: who(me.user) });
    if (error || !data?.ok) return fail(data?.message || "Could not add the money.", 500);
    return NextResponse.json({ ok: true, balance: data.balance, bonus, created: !found.wallet, last4: phone.slice(-4) });
  }

  return fail("Unknown action");
}
