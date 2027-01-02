import { NextResponse, after } from "next/server";
import { alertStaffLater } from "@/lib/orderAlert";
import { findWallet, checkPin, isPin as isWalletPin } from "@/lib/wallet";
import { hasFeature, canPickTime } from "@/lib/features";
import { selectCompat, writeCompat, missingColumn } from "@/lib/dbCompat";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { isUuid } from "@/lib/format";
import { validateLines, priceOrder } from "@/lib/order";
import { createPayment, phonepeConfigured } from "@/lib/phonepe";
import { createCashfreeOrder, cashfreeEnv } from "@/lib/cashfree";
import { atShop, guardOn } from "@/lib/geo";
import { payRoute, payStartFailed } from "@/lib/shopGateway";
import { clientHash, safeEqual } from "@/lib/secure";
import { isOpenAt, nextOpening, nextOpeningParts } from "@/lib/hours";
import { checkPickup, checkArrive } from "@/lib/schedule";
import { loyaltyReward } from "@/lib/order";
import { DEMO_SHOP_ID } from "@/lib/site";
import { nightPrice } from "@/lib/nightPrice";
import { cleanSub } from "@/lib/push";
import { loyaltyFor, comebackFor } from "@/lib/loyalty";
import { pointsFor, pointsPass } from "@/lib/points";
import { pointsUse, pointsEarned } from "@/lib/pointsMath";
import { bestOffer } from "@/lib/offers";
import { cleanRequests, cleanRequestNote } from "@/lib/requests";

export const dynamic = "force-dynamic";

// Every refusal has a code, so the customer's phone can show it in their language.
const fail = (message, status = 400, code = "invalid", extra = {}) => NextResponse.json({ error: message, code, ...extra }, { status });
const isMobile = (p) => typeof p === "string" && /^[6-9]\d{9}$/.test(p);

// Customer places an order. The server sets the prices from the database.
// GET: a no-op "wake up" ping the menu sends when the cart opens, so the server is already running (no cold
// start) when the customer taps Pay.
export async function GET() {
  return new NextResponse(null, { status: 204, headers: { "Cache-Control": "no-store" } });
}

export async function POST(req) {
  const body = await req.json().catch(() => null);
  const shopId = body?.shopId;
  const lines = validateLines(body?.lines);
  if (!isUuid(shopId) || !lines) return fail("Invalid order", 400, "invalid");

  const db = supabaseAdmin();
  // Speed: the menu is read at the same time as the shop (it only needs the shop id).
  const menuP = selectCompat((c) => db.from("menu_items").select(c).eq("shop_id", shopId),
    "id, name, category, price, available, counter_only, spice, stock", ["spice", "stock"]).catch(() => ({ data: null }));
  const { data: shop, error: shopError } = await selectCompat((c) => db.from("shops").select(c).eq("id", shopId).maybeSingle(),
    "id, name, owner_id, payment_mode, accepting_orders, opens_at, closes_at, closed_days, suspended, cf_vendor_id, cf_vendor_status, split_percent, allow_cash, features, table_count, geo_guard, geo_lat, geo_lng, geo_radius_m, loyalty_every, loyalty_cap, night_price, upi_paused, wallet_on, comeback_off, comeback_days, tips_on, points_on, points_per_100, points_redeem, points_value, points_days, court_id", ["court_id", "points_on", "points_per_100", "points_redeem", "points_value", "points_days", "comeback_off", "comeback_days", "tips_on", "allow_cash", "features", "table_count", "geo_guard", "geo_lat", "geo_lng", "geo_radius_m", "loyalty_every", "loyalty_cap", "night_price", "upi_paused", "wallet_on"]);
  if (shopError) return fail("Could not load the shop", 500, "failed");
  if (!shop) return fail("Shop not found", 404, "invalid");
  if (shop.suspended) return fail("This shop is not taking QR orders right now. Please order at the counter.", 400, "paused");
  if (!shop.accepting_orders) return fail("This shop is not taking QR orders right now. Please order at the counter.", 400, "paused");
  if (!isOpenAt(shop) && shopId !== DEMO_SHOP_ID) { // the website's demo shop is always open
    const next = nextOpening(shop);
    return fail(`The shop is closed now.${next ? ` It opens ${next}.` : ""}`, 409, "closed", { next: nextOpeningParts(shop) });
  }

  // Table service: the number comes from the table's own QR. Without the feature, the order is a normal counter order.
  let tableNo = null;
  if (body?.table !== undefined && body?.table !== null && hasFeature(shop, "tables")) {
    const n = Number(body.table);
    if (!Number.isInteger(n) || n < 1 || n > Number(shop.table_count || 0)) return fail("This table's QR code isn't set up. Please order at the counter.", 400, "badTable");
    tableNo = n;
  }
  // Order for later: a time later today, on a 15-minute step, while the shop is open.
  let pickupAt = null;
  if (body?.pickupAt) {
    if (!canPickTime(shop)) return fail("This shop doesn't take orders for later. Please order for now.", 400, "noSchedule");
    pickupAt = checkPickup(shop, body.pickupAt);
    if (!pickupAt) return fail("That time isn't available any more. Please pick another time.", 400, "badTime");
  } else if (body?.arriveIn !== undefined && body?.arriveIn !== null && !tableNo) {
    // "I'm on my way": ready in 5–30 minutes, when the customer arrives.
    if (!canPickTime(shop)) return fail("This shop doesn't take orders for later. Please order for now.", 400, "noSchedule");
    pickupAt = checkArrive(shop, body.arriveIn);
    if (!pickupAt) return fail("That time isn't available any more. Please pick another time.", 400, "badTime");
  }
  const extra = { ...(tableNo ? { table_no: tableNo } : {}), ...(pickupAt ? { pickup_at: pickupAt.toISOString() } : {}) };
  // "Need anything?" (spoon, tissue…) — for orders the customer picks up, never table orders.
  const requests = tableNo ? [] : cleanRequests(body?.requests);
  const requestNote = tableNo ? "" : cleanRequestNote(body?.requestNote);
  if (requests.length) extra.requests = requests;
  if (requestNote) extra.request_note = requestNote;
  // "Add to my token #42": the customer's earlier order today, still waiting to be collected. The new order keeps
  // that token number (database update 055). If it was collected meanwhile, this order simply gets a new token.
  if (!tableNo && body?.addTo && isUuid(body.addTo.orderId) && typeof body.addTo.code === "string" && body.addTo.code.length <= 64) {
    const { data: parent } = await db.from("orders").select("id, shop_id, status, token, access_code, day, table_no, session_id").eq("id", body.addTo.orderId).maybeSingle();
    const todayIndia = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date());
    if (parent && parent.shop_id === shopId && parent.status === "paid" && parent.token && !parent.table_no && !parent.session_id
      && parent.day === todayIndia && safeEqual(parent.access_code || "", body.addTo.code)) extra.parent_id = parent.id;
  }

  // GPS guard: the phone must be at the shop. "On my way" and "for later" orders may come from outside,
  // but only paid online first (never cash), so nobody can place unpaid orders from home.
  if (guardOn(shop)) {
    const loc = body?.loc && { lat: Number(body.loc.lat), lng: Number(body.loc.lng), acc: Number(body.loc.acc) };
    const here = atShop(shop, loc);
    const outsideOk = pickupAt && body?.pay !== "cash";
    if (!here.ok && !outsideOk) {
      if (here.why === "noLocation") return fail("This shop takes QR orders only at the shop. Please allow location and try again.", 403, "needLocation");
      if (here.why === "rough") return fail("Your location is not clear. Please turn on GPS (Location) and try again.", 403, "roughLocation");
      return fail(pickupAt ? "You're away from the shop. Orders for later must be paid online." : "You're too far from the shop. QR orders work only at the shop.", 403, "tooFar", { distance: here.distance });
    }
  }

  const { data: menu } = await menuP;
  // Something sold out while the customer was choosing: tell them, never silently drop it.
  const soldOut = [...new Set(lines.map((l) => (menu || []).find((m) => m.id === l.itemId)).filter((m) => m && !m.available))];
  if (soldOut.length) {
    return NextResponse.json(
      { error: `Sorry, ${soldOut.map((m) => m.name).join(", ")} just sold out. We've removed it from your cart.`, code: "soldOut", soldOut: soldOut.map((m) => m.id) },
      { status: 409 },
    );
  }
  // Night prices (if the shop turned them on): the price right now, the same one the menu shows.
  const nowPrices = new Date();
  for (const m of menu || []) m.price = nightPrice(m, shop.night_price, nowPrices);
  const priced = priceOrder(lines, menu || [], { options: hasFeature(shop, "options") });
  const { items } = priced;
  let amount = priced.amount;
  if (!items.length || amount <= 0) return fail("None of these items can be ordered online.", 400, "notOrderable");
  // Daily stock: never take more than what's left.
  const want = new Map();
  for (const i of items) want.set(i.item_id, (want.get(i.item_id) || 0) + i.qty);
  const short = (menu || []).filter((m) => m.stock !== null && m.stock !== undefined && want.has(m.id) && want.get(m.id) > m.stock);
  if (short.length) {
    const m = short[0];
    return NextResponse.json({ error: m.stock > 0 ? `Only ${m.stock} ${m.name} left. Please change the quantity.` : `Sorry, ${m.name} just sold out.`, code: "lowStock", soldOut: short.filter((x) => x.stock === 0).map((x) => x.id) }, { status: 409 });
  }
  const client = clientHash(req);
  // Speed: which Cashfree account takes the money, and the flood-guard count, are looked up now, side by side with
  // the rewards below, instead of one after another. (.catch here only stops an early "unhandled" warning: the
  // real error still comes out where they are awaited.)
  const routeP = shop.payment_mode === "cashfree" && shop.upi_paused !== true ? payRoute(db, shop) : Promise.resolve(null);
  routeP.catch(() => {});
  const recentP = db.from("orders").select("id", { count: "exact", head: true })
    .eq("client_hash", client).eq("status", "awaiting_payment").gte("created_at", new Date(Date.now() - 10 * 60 * 1000).toISOString());
  // Rewards: "every Nth order, one item free", counted by the customer's phone (stored only as a one-way code).
  // Not for table bills (paid together at the end).
  let reward = { discount: 0, key: null };
  const rewardPhone = typeof body?.phone === "string" ? body.phone : typeof body?.rewardPhone === "string" ? body.rewardPhone : "";
  const counterBill = !(tableNo && !pickupAt); // not table bills (paid together at the end)
  let pts = null;
  const offersP = amount > 0 && counterBill
    ? Promise.resolve(db.from("shop_offers").select("id, name, kind, value, min_bill, max_off, buy, get, item_ids, starts_at, ends_at, daily_from, daily_to, days, active, stack")
      .eq("shop_id", shopId).eq("active", true).gte("ends_at", new Date().toISOString()).limit(100)).then((r) => (r.error ? [] : r.data || []), () => [])
    : Promise.resolve([]);
  if (amount > 0 && counterBill) {
    const [l, cb, p] = await Promise.all([ // side by side, not one after another
      loyaltyFor(db, shop, rewardPhone).catch(() => null),
      comebackFor(db, shop, rewardPhone).catch(() => null),
      pointsFor(db, shop, rewardPhone).catch(() => null),
    ]);
    if (l) reward = { discount: Math.min(amount, loyaltyReward(items, l.every, l.cap, l.count)), key: l.key };
    // Comeback offer (the bigger of the two, never both).
    if (cb) reward = { discount: Math.max(reward.discount, Math.min(amount, cb.off)), key: reward.key || cb.key };
    pts = p;
    if (pts) { reward.key = reward.key || pts.key; reward.pass = pointsPass(pts.key); }
  }
  // Offers & festivals (the shop's own): the best one that is on right now, worked out here, never trusted from the
  // phone. "Combine" offers add to the reward above; others replace it when they save more.
  let offerUsed = null, doublePoints = false;
  if (amount > 0 && counterBill) {
    const offers = await offersP; // [] when there is no offers table yet (update 071)
    const best = bestOffer(offers || [], items);
    doublePoints = best.doublePoints;
    if (best.offer && best.off > 0) {
      if (best.offer.stack) { reward.discount = Math.min(amount, reward.discount + best.off); offerUsed = { name: best.offer.name, off: best.off }; }
      else if (best.off > reward.discount) { reward.discount = Math.min(amount, best.off); offerUsed = { name: best.offer.name, off: reward.discount }; }
    }
  }
  // Reward points, last, on what is left: spent only when the customer asks, only on a phone that ordered here
  // before with this number (the pass), and never more than the bill.
  if (pts && body?.usePoints === true && typeof body?.pointsPass === "string" && safeEqual(reward.pass, body.pointsPass)) {
    const use = pointsUse(pts.balance, amount - reward.discount, pts.rules);
    if (use.points > 0) { reward.discount += use.off; reward.points = use.points; }
  }
  const rewardCols = {
    ...(reward.discount > 0 || reward.key ? { discount: reward.discount } : {}),
    ...(reward.key ? { loyalty_key: reward.key } : {}),
    ...(reward.points ? { points_used: reward.points } : {}),
    ...(offerUsed ? { offer_name: offerUsed.name, offer_off: offerUsed.off } : {}),
    ...(doublePoints && pts ? { points_bonus: pointsEarned(amount - reward.discount, pts.rules) } : {}),
  };
  // The phone's "ready" alert address, if the customer allowed alerts when they tapped Pay.
  const sub = cleanSub(body?.pushSub);
  if (sub) rewardCols.push_sub = sub;
  // The mobile number (already typed for UPI, rewards or "WhatsApp me when ready"): only to send "your order is ready".
  const notify = [body?.phone, body?.rewardPhone, body?.notifyPhone].find((p) => typeof p === "string" && /^[6-9]\d{9}$/.test(p));
  if (notify && !(tableNo && !pickupAt)) rewardCols.notify_phone = notify;
  amount -= reward.discount;
  // The reward covers the whole order: nothing to pay, the token comes straight away.
  if (amount === 0 && reward.discount > 0) {
    const { data: free, error: freeErr } = await writeCompat((row) => db.from("orders").insert(row).select("id, access_code").single(),
      { shop_id: shopId, items, amount: 0, payment_mode: "cash", client_hash: client, ...extra, ...rewardCols }, ["table_no", "pickup_at", "push_sub", "discount", "loyalty_key", "points_used", "offer_name", "offer_off", "points_bonus", "notify_phone", "requests", "request_note", "parent_id"]);
    if (freeErr) return fail("Could not create the order", 500, "failed");
    const { error: tokErr } = await db.rpc("mark_order_paid", { p_order_id: free.id, p_mode: "cash", p_ref: "REWARD" });
    if (tokErr) return fail("Could not create the order", 500, "failed");
    alertStaffLater(db, free.id, after);
    await db.from("orders").update({ cash_received_at: new Date().toISOString() }).eq("id", free.id);
    return NextResponse.json({ orderId: free.id, code: free.access_code, pointsPass: reward.pass, mode: "cash", amount: 0, discount: reward.discount, offer: offerUsed, items });
  }

  // Dine-in: every order from a table goes on that table's running bill and straight to the kitchen.
  // The table pays once at the end, when staff print the bill (works after database update 022).
  if (tableNo && !pickupAt) {
    const since10 = new Date(Date.now() - 10 * 60 * 1000).toISOString();
    const { count: recentTable } = await db.from("orders").select("id", { count: "exact", head: true })
      .eq("client_hash", client).eq("shop_id", shopId).eq("payment_mode", "table").gte("created_at", since10);
    if ((recentTable || 0) >= 8) return fail("Too many orders from this phone. Please ask the staff.", 429, "tooMany");
    const session = await liveSession(db, shopId, tableNo);
    if (session === "closedBill") return fail("This table's bill is already paid. Please ask the staff to clear the table.", 409, "tablePaid");
    if (session) {
      // While the customer is paying the bill online, no new orders on it (the amount must not change).
      const since15 = new Date(Date.now() - 15 * 60000).toISOString();
      const { data: paying } = await db.from("table_payments").select("id").eq("session_id", session.id).eq("status", "awaiting").neq("mode", "test").gte("created_at", since15).limit(1);
      if (paying?.length) return fail("This table's bill is being paid right now. Please wait a minute, or ask the staff.", 409, "billPaying");
      const { data: tabOrder, error: tabErr } = await db.from("orders").insert({
        shop_id: shopId, items, amount, payment_mode: "table", client_hash: client, table_no: tableNo, session_id: session.id,
      }).select("id, access_code").single();
      if (tabErr) return fail("Could not create the order", 500, "failed");
      const { error: tokErr } = await db.rpc("mark_order_paid", { p_order_id: tabOrder.id, p_mode: "table", p_ref: "TABLE" });
      if (tokErr) return fail("Could not create the order", 500, "failed");
    alertStaffLater(db, tabOrder.id, after);
      if (session.status === "billed") await db.from("table_sessions").update({ status: "open" }).eq("id", session.id); // bill must be printed again
      return NextResponse.json({ orderId: tabOrder.id, code: tabOrder.access_code, pointsPass: reward.pass, mode: "table", amount, items });
    }
  }

  // Tip for the staff (if the shop turned tips on): ₹5, ₹10 or ₹20 on top of the bill, never on a table bill.
  const tip = shop.tips_on === true && [5, 10, 20].includes(Number(body?.tip)) && !(tableNo && !pickupAt) ? Number(body.tip) : 0;
  if (tip) { amount += tip; rewardCols.tip = tip; }

  // Cash at the counter: a token right away; staff collect the cash before handing over.
  const payCash = body?.pay === "cash";
  // Which Cashfree account takes the money. If the shop's online payment is off, customers pay at the counter.
  // The owner switched to "cash only for now": no UPI, cash at the counter always allowed.
  const upiOff = shop.upi_paused === true;
  const route = await routeP;
  if (payCash && shop.allow_cash !== true && !route?.down && !upiOff) return fail("This shop doesn't take cash orders by QR. Please pay by UPI.", 400, "noCash");
  if (payCash) {
    // Stops fake cash orders: one phone can have at most 3 cash orders waiting for payment.
    const { count: open } = await db
      .from("orders")
      .select("id", { count: "exact", head: true })
      .eq("client_hash", client)
      .eq("shop_id", shopId)
      .eq("payment_mode", "cash")
      .eq("status", "paid")
      .is("cash_received_at", null);
    if ((open || 0) >= 3) return fail("You already have cash orders waiting. Please pay for them at the counter first.", 429, "cashLimit");
    // Didn't come for 2 cash orders this week: this phone pays by UPI for now (stops joke orders).
    const { count: noShows, error: nsErr } = await db.from("orders").select("id", { count: "exact", head: true })
      .eq("client_hash", client).eq("shop_id", shopId).eq("no_show", true).gte("created_at", new Date(Date.now() - 7 * 86400000).toISOString());
    if (!nsErr && (noShows || 0) >= 2) return fail("You didn't come for your earlier cash orders. Please pay by UPI this time.", 429, "noShowBlock");
    const { data: cashOrder, error: cashErr } = await writeCompat((row) => db.from("orders").insert(row).select("id, access_code").single(),
      { shop_id: shopId, items, amount, payment_mode: "cash", client_hash: client, ...extra, ...rewardCols }, ["table_no", "pickup_at", "push_sub", "discount", "loyalty_key", "points_used", "offer_name", "offer_off", "points_bonus", "notify_phone", "requests", "request_note", "parent_id"]);
    if (cashErr) return fail("Could not create the order", 500, "failed");
    const { error: tokErr } = await db.rpc("mark_order_paid", { p_order_id: cashOrder.id, p_mode: "cash", p_ref: "CASH" });
    if (tokErr) return fail("Could not create the order", 500, "failed");
    alertStaffLater(db, cashOrder.id, after);
    return NextResponse.json({ orderId: cashOrder.id, code: cashOrder.access_code, pointsPass: reward.pass, mode: "cash", amount, discount: reward.discount, offer: offerUsed, items });
  }

  // Pay from the shop's prepaid wallet: phone + PIN, balance taken and token given together.
  if (body?.pay === "wallet") {
    if (shop.wallet_on !== true) return fail("This shop doesn't have a wallet.", 400, "noWallet");
    const wp = String(body?.wallet?.phone || "").replace(/\D/g, "").slice(-10);
    const pin = String(body?.wallet?.pin || "");
    if (!isMobile(wp)) return fail("Please enter a valid 10-digit mobile number.", 400, "phone");
    if (!isWalletPin(pin)) return fail("Enter your 4-digit wallet PIN.", 400, "pin");
    const found = await findWallet(db, shopId, wp);
    if (found.error) return fail("The wallet isn't working right now. Please pay another way.", 503, "walletDown");
    if (!found.wallet) return fail("No wallet on this number at this shop. Top up first.", 404, "noWallet");
    const bad = await checkPin(db, found.wallet, pin);
    if (bad) return fail(bad.error, bad.status, bad.code);
    if (found.wallet.balance < amount) return fail(`Your wallet has ₹${found.wallet.balance}. This order is ₹${amount}. Please top up or pay another way.`, 400, "lowBalance");
    const { data: wOrder, error: wErr } = await writeCompat((row) => db.from("orders").insert(row).select("id, access_code").single(),
      { shop_id: shopId, items, amount, payment_mode: "wallet", client_hash: client, ...extra, ...rewardCols }, ["table_no", "pickup_at", "push_sub", "discount", "loyalty_key", "points_used", "offer_name", "offer_off", "points_bonus", "notify_phone", "requests", "request_note", "parent_id"]);
    if (wErr) return fail("Could not create the order", 500, "failed");
    const { data: paid, error: payErr } = await db.rpc("wallet_pay", { p_wallet: found.wallet.id, p_order: wOrder.id });
    if (payErr || !paid?.ok) {
      await db.from("orders").update({ status: "cancelled" }).eq("id", wOrder.id).eq("status", "awaiting_payment");
      return fail(paid?.code === "lowBalance" ? "Not enough balance in your wallet." : paid?.code === "refundOpen" ? "You asked for your wallet money back, so it can't be spent now. Cancel that request in 👛 Wallet, or pay another way." : "Wallet payment failed. Please try again.", 400, paid?.code || "failed");
    }
    alertStaffLater(db, wOrder.id, after);
    return NextResponse.json({ orderId: wOrder.id, code: wOrder.access_code, pointsPass: reward.pass, mode: "wallet", amount, items, balance: paid.balance, discount: reward.discount });
  }

  const mode = shop.payment_mode;
  if (upiOff) return fail("This shop is taking cash only right now. Please choose Pay at counter.", 503, "payDown");
  if (mode === "phonepe" && !phonepeConfigured()) return fail("Online payment is not set up yet. Please pay at the counter.", 503, "notSetUp");
  if (mode === "cashfree" && route?.down) return fail("Online payment is not working at this shop right now. Please choose Pay at counter.", 503, "payDown");
  if (mode === "cashfree" && !isMobile(body?.phone)) return fail("Please enter a valid 10-digit mobile number.", 400, "phone");

  // Flood guard: one device can't pile up more than 8 unpaid orders in 10 minutes.
  const { count: recent } = await recentP;
  if ((recent || 0) >= 8) return fail("Too many unpaid orders from this phone. Please wait a few minutes.", 429, "tooMany");

  const { data: order, error } = await writeCompat((row) => db.from("orders").insert(row).select("id, access_code").single(),
    { shop_id: shopId, items, amount, payment_mode: mode, client_hash: client, ...extra, ...rewardCols }, ["table_no", "pickup_at", "push_sub", "discount", "loyalty_key", "points_used", "offer_name", "offer_off", "points_bonus", "notify_phone", "requests", "request_note", "parent_id"]);
  if (error) return fail("Could not create the order", 500, "failed");

  if (mode === "test") {
    return NextResponse.json({ orderId: order.id, code: order.access_code, pointsPass: reward.pass, mode: "test", amount, items });
  }

  const site = (process.env.NEXT_PUBLIC_SITE_URL || "").replace(/\/+$/, "");
  // Ordered from a food court (one cart, several shops): after paying, back to the court's pay screen, which
  // shows this token and the next shop to pay. Only when this shop really is in that court.
  let returnUrl = `${site}/s/${shopId}/o/${order.id}?c=${order.access_code}`;
  if (typeof body?.court === "string" && /^[a-z0-9][a-z0-9-]{1,38}[a-z0-9]$/.test(body.court) && shop.court_id) {
    const { data: ct } = await db.from("food_courts").select("slug").eq("id", shop.court_id).maybeSingle();
    if (ct?.slug === body.court) returnUrl = `${site}/c/${ct.slug}/pay`;
  }
  try {
    if (mode === "cashfree") {
      const cf = await createCashfreeOrder({
        orderId: order.id, amountRupees: amount, phone: body.phone, returnUrl, notifyUrl: `${site}/api/cashfree/webhook`,
        creds: route.creds, split: route.split, // the shop's own account, or Easy Split to the shop's bank
      });
      return NextResponse.json({
        orderId: order.id, code: order.access_code, pointsPass: reward.pass, mode: "cashfree",
        paymentSessionId: cf.paymentSessionId, cashfreeEnv: cashfreeEnv(), amount,
      });
    }
    const pay = await createPayment({ orderId: order.id, amountRupees: amount, redirectUrl: returnUrl });
    return NextResponse.json({ orderId: order.id, code: order.access_code, pointsPass: reward.pass, mode: "phonepe", redirectUrl: pay.redirectUrl });
  } catch (e) {
    await db.from("orders").update({ status: "cancelled" }).eq("id", order.id);
    if (mode === "cashfree" && await payStartFailed(db, route, e, shop.name)) return fail("Online payment is not working at this shop right now. Please choose Pay at counter.", 503, "payDown");
    return fail("Payment could not start. Please try again.", 502, "failed");
  }
}

// The table's open bill, opening one if the table is free. "closedBill" if it's paid and waiting to be cleared.
// null if the database doesn't have table bills yet (then the order is paid for now, as before).
async function liveSession(db, shopId, tableNo) {
  for (let attempt = 0; attempt < 2; attempt++) {
    const { data, error } = await db.from("table_sessions").select("id, status")
      .eq("shop_id", shopId).eq("table_no", tableNo).in("status", ["open", "billed", "paid"]).limit(1);
    if (error) return null;
    if (data?.length) return data[0].status === "paid" ? "closedBill" : data[0];
    const { data: made, error: insErr } = await db.from("table_sessions").insert({ shop_id: shopId, table_no: tableNo, status: "open" }).select("id, status").single();
    if (!insErr && made) return made;
    // Two phones at the same table at once: the other one opened it; read it again.
  }
  return null;
}
