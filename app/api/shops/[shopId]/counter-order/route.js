import { NextResponse, after } from "next/server";
import { alertStaffLater } from "@/lib/orderAlert";
import QRCode from "qrcode";
import { selectCompat, writeCompat } from "@/lib/dbCompat";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { isUuid } from "@/lib/format";
import { shopUser } from "@/lib/accounts";
import { validateLines, priceOrder } from "@/lib/order";
import { hasFeature } from "@/lib/features";
import { nightPrice } from "@/lib/nightPrice";
import { createCashfreeOrder, upiQr } from "@/lib/cashfree";
import { payRoute, payStartFailed } from "@/lib/shopGateway";
import { clientHash } from "@/lib/secure";

export const dynamic = "force-dynamic";

const fail = (error, status = 400, code = "invalid", extra = {}) => NextResponse.json({ error, code, ...extra }, { status });
const ROLES = ["owner", "manager", "cashier", "waiter"];
const isMobile = (p) => typeof p === "string" && /^[6-9]\d{9}$/.test(p);
const SHOP_COLS = "id, name, owner_id, payment_mode, suspended, cf_vendor_id, cf_vendor_status, split_percent, features, night_price, owner_phone";
const upiOffFor = async (db, shopId) => { const { data } = await db.from("shops").select("upi_paused").eq("id", shopId).maybeSingle(); return data?.upi_paused === true; };

// POST { lines, pay: "qr" | "cash", phone? } — staff take an order at the counter for a customer who can't scan
// the menu QR (an elderly customer, a basic phone). Prices come from the database, like every order.
// "qr": a payment QR with the amount fixed, shown on the staff phone; the token comes when the money arrives.
// "cash": the staff took the cash, so the token comes now with the cash already marked received.
export async function POST(req, { params }) {
  const { shopId } = await params;
  if (!isUuid(shopId)) return fail("Not found", 404, "notFound");
  const body = await req.json().catch(() => null);
  const lines = validateLines(body?.lines);
  const pay = body?.pay;
  if (!lines || !["qr", "cash", "swiggy", "zomato"].includes(pay)) return fail("Please add items first.", 400, "invalid");
  // Swiggy / Zomato: the customer already paid on the app; staff type the app's order number.
  const delivery = pay === "swiggy" || pay === "zomato";
  const ref = delivery ? String(body?.platformRef || "").trim().replace(/[^A-Za-z0-9#-]/g, "").slice(0, 30) : "";
  if (delivery && ref.length < 3) return fail(`Type the ${pay === "swiggy" ? "Swiggy" : "Zomato"} order number (at least 3 letters or numbers).`, 400, "ref");
  if (body?.phone !== undefined && body.phone !== "" && !isMobile(body.phone)) return fail("Please enter a valid 10-digit mobile number, or leave it empty.", 400, "phone");

  const db = supabaseAdmin();
  const me = await shopUser(req, db, shopId, SHOP_COLS).catch(() => null);
  if (!me) return fail("Please sign in again.", 401, "signin");
  if (!ROLES.includes(me.role)) return fail("Only the owner, manager, cashier or waiter can take counter orders.", 403, "role");
  const shop = me.shop;
  if (shop.suspended) return fail("This shop's Paytoken is paused. Please contact Paytoken.", 400, "paused");

  const { data: menu, error: menuErr } = await selectCompat((c) => db.from("menu_items").select(c).eq("shop_id", shopId),
    "id, name, category, price, available, counter_only, spice, stock", ["spice", "stock"]);
  if (menuErr) return fail("Could not load the menu. Please try again.", 503, "failed");
  const soldOut = [...new Set(lines.map((l) => (menu || []).find((m) => m.id === l.itemId)).filter((m) => m && !m.available))];
  if (soldOut.length) return fail(`${soldOut.map((m) => m.name).join(", ")} is sold out.`, 409, "soldOut", { soldOut: soldOut.map((m) => m.id) });
  const now = new Date();
  // At the counter, "counter only" items (sold only at the counter, never by the menu QR) can be sold too.
  const rows = (menu || []).map((m) => ({ ...m, counter_only: false, price: nightPrice(m, shop.night_price, now) }));
  const { items, amount } = priceOrder(lines, rows, { options: hasFeature(shop, "options") });
  if (!items.length || amount <= 0) return fail("Please add items first.", 400, "invalid");
  const want = new Map();
  for (const i of items) want.set(i.item_id, (want.get(i.item_id) || 0) + i.qty);
  const short = rows.filter((m) => m.stock !== null && m.stock !== undefined && want.has(m.id) && want.get(m.id) > m.stock);
  if (short.length) {
    const m = short[0];
    return fail(m.stock > 0 ? `Only ${m.stock} ${m.name} left.` : `${m.name} is sold out.`, 409, "lowStock", { soldOut: short.filter((x) => x.stock === 0).map((x) => x.id) });
  }
  const client = clientHash(req);
  const phone = isMobile(body?.phone) ? body.phone : "";
  const base = { shop_id: shopId, items, amount, client_hash: client, ...(phone ? { notify_phone: phone } : {}) };

  if (delivery) {
    const { data: dup } = await db.from("orders").select("id, token").eq("shop_id", shopId).eq("payment_mode", pay).eq("platform_ref", ref)
      .gte("created_at", new Date(Date.now() - 24 * 3600000).toISOString()).limit(1);
    if (dup?.length) return fail(`This ${pay === "swiggy" ? "Swiggy" : "Zomato"} order (${ref}) is already on the screen as token #${dup[0].token}.`, 409, "duplicate");
    const { data: o, error } = await db.from("orders").insert({ ...base, payment_mode: pay, platform_ref: ref }).select("id, access_code").single();
    if (error) return fail(/platform_ref|payment_mode/.test(error.message || "") ? "Swiggy/Zomato orders need database update 064. Ask Paytoken to run it." : "Could not create the order. Please try again.", 503, "failed");
    const { error: tokErr } = await db.rpc("mark_order_paid", { p_order_id: o.id, p_mode: pay, p_ref: `${pay.toUpperCase()} ${ref}` });
    if (tokErr) { await db.from("orders").update({ status: "cancelled" }).eq("id", o.id); return fail("Could not create the order. Please try again.", 500, "failed"); }
    alertStaffLater(db, o.id, after);
    const { data: t } = await db.from("orders").select("token").eq("id", o.id).maybeSingle();
    return NextResponse.json({ orderId: o.id, code: o.access_code, mode: pay, amount, items, token: t?.token ?? null, platformRef: ref });
  }

  if (pay === "cash") {
    const { data: o, error } = await writeCompat((row) => db.from("orders").insert(row).select("id, access_code").single(),
      { ...base, payment_mode: "cash" }, ["notify_phone"]);
    if (error) return fail("Could not create the order. Please try again.", 500, "failed");
    const { error: tokErr } = await db.rpc("mark_order_paid", { p_order_id: o.id, p_mode: "cash", p_ref: "COUNTER" });
    if (tokErr) return fail("Could not create the order. Please try again.", 500, "failed");
    alertStaffLater(db, o.id, after);
    await db.from("orders").update({ cash_received_at: new Date().toISOString() }).eq("id", o.id);
    const { data: t } = await db.from("orders").select("token").eq("id", o.id).maybeSingle();
    return NextResponse.json({ orderId: o.id, code: o.access_code, mode: "cash", amount, items, token: t?.token ?? null });
  }

  // QR: only shops with online payment on. Test shops get a sample QR and a "Mark paid (test)" button.
  const mode = shop.payment_mode;
  if (await upiOffFor(db, shopId).catch(() => false)) return fail("UPI is switched off for now (cash only). Please take cash.", 400, "upiOff");
  if (mode !== "cashfree" && mode !== "test") return fail("The payment QR needs online payments (Cashfree) turned on. Please take cash.", 400, "noOnline");
  const route = mode === "cashfree" ? await payRoute(db, shop) : null;
  if (route?.down) return fail("Online payment is not working right now. Please take cash.", 503, "payDown");
  const { data: order, error } = await writeCompat((row) => db.from("orders").insert(row).select("id, access_code").single(),
    { ...base, payment_mode: mode }, ["notify_phone"]);
  if (error) return fail("Could not create the order. Please try again.", 500, "failed");

  if (mode === "test") {
    const qr = await QRCode.toDataURL(`upi://pay?pa=test@paytoken&pn=TEST&am=${amount}&cu=INR`, { margin: 1, width: 360 });
    return NextResponse.json({ orderId: order.id, code: order.access_code, mode: "test", amount, items, qr });
  }
  const site = (process.env.NEXT_PUBLIC_SITE_URL || "").replace(/\/+$/, "");
  try {
    // Cashfree needs a customer mobile number: the customer's if staff typed it, else the shop's own.
    const cfPhone = phone || (isMobile(shop.owner_phone) ? shop.owner_phone : "9999999999");
    const cf = await createCashfreeOrder({
      orderId: order.id, amountRupees: amount, phone: cfPhone,
      returnUrl: `${site}/s/${shopId}/o/${order.id}?c=${order.access_code}`, notifyUrl: `${site}/api/cashfree/webhook`,
      creds: route.creds, split: route.split,
    });
    let qr, payLink = false;
    try { qr = await upiQr(cf.paymentSessionId); } catch {
      // Cashfree didn't give a UPI QR (some accounts aren't allowed that extra: "POST/orders/pay is not enabled").
      // The order is still open at Cashfree, so the QR opens this order's page, which starts Cashfree's payment
      // screen right away. The customer pays there with any UPI app; the token appears when the bank confirms.
      qr = await QRCode.toDataURL(`${site}/s/${shopId}/o/${order.id}?c=${order.access_code}&pay=1`, { margin: 1, width: 360 });
      payLink = true;
    }
    return NextResponse.json({ orderId: order.id, code: order.access_code, mode: "cashfree", amount, items, qr, payLink });
  } catch (e) {
    await db.from("orders").update({ status: "cancelled" }).eq("id", order.id).eq("status", "awaiting_payment");
    if (await payStartFailed(db, route, e, shop.name)) return fail("Online payment is not working right now. Please take cash.", 503, "payDown");
    return fail("The payment QR could not be made. Please try again, or take cash.", 502, "failed");
  }
}
