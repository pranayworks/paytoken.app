import { NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { isUuid } from "@/lib/format";
import { shopUser } from "@/lib/accounts";
import { logActivity } from "@/lib/activity";
import { isMobile, isPin, findWallet, createWallet, bonusFor, topupRoute, walletHistory, resetPin, refundPlan, openRefund, payRefund, counterRequests, acceptCounter, refundEveryone, MAX_BALANCE } from "@/lib/wallet";

export const dynamic = "force-dynamic";
const fail = (error, status = 400, code = "") => NextResponse.json({ error, ...(code ? { code } : {}) }, { status });
const NOT_READY = "The wallet needs database update 058. Ask Paytoken to run it.";
const COLS = "id, name, owner_id, payment_mode, cf_vendor_id, cf_vendor_status, split_percent, wallet_on, wallet_bonus";
const isUuidLike = (v) => typeof v === "string" && /^[0-9a-f-]{36}$/i.test(v);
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
  // Money-back requests: open ones (with today's amounts worked out again) and the last few done.
  const { data: reqs } = await db.from("wallet_refunds").select("id, wallet_id, amount, upi_amount, cash_amount, bonus_void, status, reason, created_at, decided_at, decided_name").eq("shop_id", shopId).order("created_at", { ascending: false }).limit(30);
  const refunds = [];
  for (const r of reqs || []) {
    const w = byId.get(r.wallet_id);
    let now = null;
    if (r.status === "requested" && w) { const pl = await refundPlan(db, { id: r.wallet_id }); if (!pl.error) now = { amount: pl.refundable, upi: pl.upi, cash: pl.cash, bonusLeft: pl.bonusLeft }; }
    refunds.push({ id: r.id, status: r.status, last4: w?.last4 || "", name: w?.name || "", amount: now?.amount ?? r.amount, upi: now?.upi ?? r.upi_amount, cash: now?.cash ?? r.cash_amount, bonusLeft: now?.bonusLeft ?? r.bonus_void, reason: r.reason, created_at: r.created_at, decided_at: r.decided_at, decided_name: r.decided_name });
  }
  // Wallet money over a period (India dates): days=1 today, 7, 30.
  const days = [1, 7, 30].includes(Number(new URL(req.url).searchParams.get("days"))) ? Number(new URL(req.url).searchParams.get("days")) : 1;
  const ist = new Date(Date.now() + 5.5 * 3600000); ist.setUTCHours(0, 0, 0, 0);
  const since = new Date(ist.getTime() - 5.5 * 3600000 - (days - 1) * 86400000).toISOString();
  const { data: pm } = await db.from("wallet_moves").select("kind, amount, bonus").eq("shop_id", shopId).gte("created_at", since).limit(5000);
  const sum = (k, f = (m) => m.amount) => (pm || []).filter((m) => m.kind === k).reduce((n, m) => n + f(m), 0);
  const period = {
    days, upiIn: sum("topup", (m) => m.amount - m.bonus), cashIn: sum("cash_topup", (m) => m.amount - m.bonus),
    bonus: sum("topup", (m) => m.bonus) + sum("cash_topup", (m) => m.bonus), spent: -sum("spend"), orderRefunds: sum("refund"),
    paidBack: -sum("payout"), bonusVoid: -sum("bonus_void"), topups: (pm || []).filter((m) => m.kind === "topup" || m.kind === "cash_topup").length,
  };
  return NextResponse.json({
    on: me.shop.wallet_on, bonus: me.shop.wallet_bonus, canEdit: me.role === "owner",
    onlineTopup: !online.error, onlineWhy: online.error || "",
    totals: { wallets: (wallets || []).length, balance: (wallets || []).reduce((n, w) => n + w.balance, 0) },
    wallets: (wallets || []).map(({ id, ...w }) => ({ ...w, key: id.slice(0, 8) })),
    moves: (moves || []).map((m) => ({ ...m, last4: byId.get(m.wallet_id)?.last4 || "", wallet_id: undefined })),
    refunds, period, pending: refunds.filter((r) => r.status === "requested").length,
    counter: (await counterRequests(db, shopId).catch(() => [])).map((t) => ({ id: t.id, amount: t.amount, bonus: t.bonus, created_at: t.created_at, last4: byId.get(t.wallet_id)?.last4 || "", name: byId.get(t.wallet_id)?.name || "" })),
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

  // A customer's money-back request: approve (UPI parts back to their UPI, the rest in cash now) or refuse.
  if (b.action === "refund") {
    if (!["owner", "manager"].includes(me.role)) return fail("Only the owner or manager can give wallet money back.", 403);
    if (!isUuidLike(b.id)) return fail("Invalid request");
    const { data: rq } = await db.from("wallet_refunds").select("id, wallet_id, status").eq("id", b.id).eq("shop_id", shopId).maybeSingle();
    if (!rq) return fail("Request not found", 404);
    if (rq.status !== "requested") return fail("This request is already closed.", 409);
    if (b.decision === "reject") {
      const reason = String(b.reason || "").replace(/[\u0000-\u001f<>]/g, " ").trim().slice(0, 200);
      await db.from("wallet_refunds").update({ status: "rejected", reason, decided_by: me.user.id, decided_name: who(me.user), decided_at: new Date().toISOString() }).eq("id", rq.id).eq("status", "requested");
      return NextResponse.json({ ok: true, status: "rejected" });
    }
    if (b.decision !== "approve") return fail("Choose approve or refuse.");
    const { data: w } = await db.from("wallets").select("id, balance, last4").eq("id", rq.wallet_id).maybeSingle();
    if (!w) return fail("Wallet not found", 404);
    const r = await payRefund(db, shopId, rq, w, { user: { id: me.user.id, email: who(me.user) } }, b.cashInstead === true);
    if (r.error) return fail(r.error, 500);
    await logActivity(db, null, { action: "Wallet money back", type: "client", id: shopId, name: me.shop.name, details: `••${w.last4} ₹${r.amount} (UPI ₹${r.upi}, cash ₹${r.cash})` }).catch(() => {});
    return NextResponse.json(r);
  }

  // Closing the wallet: give every customer their money back (UPI now, cash parts wait at the counter). Owner only.
  if (b.action === "refundAll") {
    if (me.role !== "owner") return fail("Only the owner can do this.", 403);
    await db.from("shops").update({ wallet_on: false }).eq("id", shopId);
    const r = await refundEveryone(db, shopId, { user: { id: me.user.id, email: who(me.user) } });
    await logActivity(db, null, { action: "Shop gave wallet money back to everyone", type: "client", id: shopId, name: me.shop.name, details: `UPI ₹${r.upiAmount} to ${r.upiWallets}; cash ₹${r.cashAmount} waiting for ${r.cashWallets}` }).catch(() => {});
    return NextResponse.json({ ok: true, ...r });
  }

  // "Pay cash at the counter" request from a customer: cash received (adds it) or not (cancels it).
  if (b.action === "counter") {
    if (!["owner", "manager"].includes(me.role)) return fail("Only the owner or manager can add cash to a wallet.", 403);
    if (!isUuidLike(b.id)) return fail("Invalid request");
    if (b.decision === "reject") {
      await db.from("wallet_topups").update({ status: "failed", ref: `NOT RECEIVED ${who(me.user)}`.slice(0, 60) }).eq("id", b.id).eq("shop_id", shopId).eq("mode", "counter").eq("status", "awaiting");
      return NextResponse.json({ ok: true, status: "rejected" });
    }
    const r = await acceptCounter(db, shopId, b.id, { id: me.user.id, name: who(me.user) });
    if (r.error) return fail(r.error, r.status);
    return NextResponse.json(r);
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
    if (w && await openRefund(db, w.id)) return fail("This customer asked for their money back. Finish or refuse that request first.", 409, "refundOpen");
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
