import { NextResponse } from "next/server";
import { minutesPerOrder, estimateMinutes } from "@/lib/waitTime";
import { topupRoute } from "@/lib/wallet";
import { takesBookings } from "@/lib/booking";
import { guardOn } from "@/lib/geo";
import { hasFeature } from "@/lib/features";
import { selectCompat, writeCompat, missingColumn } from "@/lib/dbCompat";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { isUuid, indiaToday } from "@/lib/format";
import { popularItemIds } from "@/lib/order";
import { isOpenAt, nextOpening, nextOpeningParts, hoursText, indiaClock } from "@/lib/hours";
import { suggestForHour } from "@/lib/suggest";
import { onlinePayDown, upiDirectOff } from "@/lib/shopGateway";
import { DEMO_SHOP_ID } from "@/lib/site";
import { nightPrice, nightNote } from "@/lib/nightPrice";

export const dynamic = "force-dynamic";

// Public menu for the customer page.
export async function GET(_req, { params }) {
  const { shopId } = await params;
  if (!isUuid(shopId)) return NextResponse.json({ error: "Shop not found" }, { status: 404 });
  const db = supabaseAdmin();
  // Speed: everything that needs only the shop id starts now, side by side with the shop itself
  // (one after another, these lookups took about 2 seconds).
  const safe = (p) => Promise.resolve(p).catch((e) => ({ data: null, error: e }));
  const itemsP = safe(selectCompat((c) => db.from("menu_items").select(c).eq("shop_id", shopId).eq("available", true).order("sort_order").order("name"),
    "id, name, category, price, counter_only, diet, spice, description, stock, photo_url, tags", ["diet", "spice", "description", "stock", "photo_url", "tags"]));
  const todayP = safe(db.from("orders").select("items, status, ready_at, handed_over_at, pickup_at, paid_at")
    .eq("shop_id", shopId).eq("day", indiaToday()).in("status", ["paid", "handed_over"]).limit(500));
  const recentP = safe(db.from("orders").select("paid_at, items").eq("shop_id", shopId).in("status", ["paid", "handed_over"])
    .gte("paid_at", new Date(Date.now() - 14 * 86400000).toISOString()).order("paid_at", { ascending: false }).limit(1500));
  const offersP = safe(db.from("shop_offers").select("id, name, note, kind, value, min_bill, max_off, buy, get, item_ids, starts_at, ends_at, daily_from, daily_to, days, theme, stack")
    .eq("shop_id", shopId).eq("active", true).gte("ends_at", new Date().toISOString()).limit(50));
  const upiOffP = upiDirectOff(db, shopId).catch(() => false);
  const { data: shop, error: shopError } = await selectCompat((c) => db.from("shops").select(c).eq("id", shopId).maybeSingle(),
    "id, name, area, owner_id, payment_mode, accepting_orders, upsell_item_id, opens_at, closes_at, closed_days, suspended, business_type, allow_cash, features, table_count, cf_vendor_id, cf_vendor_status, menu_filters, bill_name, bill_address, bill_phone, owner_phone, geo_guard, geo_lat, geo_lng, instagram, show_diet_filter, show_cat_filter, loyalty_every, loyalty_cap, night_price, cover_url, bookings_on, upi_paused, wallet_on, wallet_bonus, show_wait, tips_on, comeback_off, comeback_days, delivery_on, menu_opts, points_on, points_per_100, points_redeem, points_value, points_days, ready_step", ["points_on", "points_per_100", "points_redeem", "points_value", "points_days", "ready_step", "menu_opts", "show_wait", "tips_on", "comeback_off", "comeback_days", "delivery_on", "wallet_on", "wallet_bonus", "upi_paused", "cover_url", "bookings_on", "night_price", "loyalty_every", "loyalty_cap", "show_diet_filter", "show_cat_filter", "allow_cash", "features", "table_count", "menu_filters", "bill_name", "bill_address", "bill_phone", "owner_phone", "geo_guard", "geo_lat", "geo_lng", "instagram"]);
  if (shop) shop.allow_cash = shop.allow_cash === true; // cash option only once the database supports it
  if (shop) shop.menu_filters = Array.isArray(shop.menu_filters) ? shop.menu_filters : [];
  if (shopError) return NextResponse.json({ error: "Could not load the shop" }, { status: 500 });
  if (!shop) return NextResponse.json({ error: "Shop not found" }, { status: 404 });
  // The lookups that need the shop's settings, also side by side.
  const wantTables = hasFeature(shop, "tables") && Number(shop.table_count || 0) > 0;
  const [{ data: items, error }, { data: today }, { data: recent }, tsR, payDown, walletR] = await Promise.all([
    itemsP, todayP, recentP,
    wantTables ? safe(db.from("table_sessions").select("id", { count: "exact", head: true }).eq("shop_id", shopId)) : Promise.resolve(null),
    shop.upi_paused === true ? Promise.resolve(true) : onlinePayDown(db, shop),
    !shop.wallet_on || shop.suspended ? safe(db.from("wallets").select("id", { count: "exact", head: true }).eq("shop_id", shop.id).gt("balance", 0)) : Promise.resolve(null),
  ]);
  if (error) return NextResponse.json({ error: "Could not load the menu" }, { status: 500 });
  // Dine-in running bills (pay at the end) work once the database has table bills.
  shop.dine_in = wantTables ? !tsR?.error : false;
  // "Reserve a table" on the menu (database update 053; on by default for shops with tables).
  shop.can_book = shop.dine_in && takesBookings(shop, true) && shop.bookings_on !== undefined;

  // "Popular today" badges come from today's paid orders (today); "Good for right now" from the last 14 days (recent).
  // "About 6 min wait right now": orders still being made × how fast this shop is finishing them today.
  // The same number feeds the live crowd meter (Settings → Customer menu). Wait time off = no meter either.
  if (shop.ready_step === false) shop.wait = { orders: 0, min: 0 }; // canteen: everything is ready, no wait
  else if (shop.show_wait !== false) {
    // Only orders paid in the last hour: an old ticket nobody marked Ready shouldn't scare customers away.
    const hourAgo = Date.now() - 60 * 60000;
    const live = (today || []).filter((o) => o.status === "paid" && !o.ready_at && new Date(o.paid_at || 0).getTime() > hourAgo
      && !(o.pickup_at && new Date(o.pickup_at).getTime() - Date.now() > 20 * 60000));
    const per = minutesPerOrder((today || []).map((o) => o.ready_at || o.handed_over_at).filter(Boolean));
    shop.wait = { orders: live.length, min: live.length ? estimateMinutes({ ahead: live.length, perOrder: per }) : 0 };
  }
  delete shop.delivery_on;
  const now = new Date();
  const suggest = suggestForHour(recent || [], items, Math.floor(indiaClock(now).min / 60));
  // The website's demo shop is always open (people try it at any hour).
  const open = shopId === DEMO_SHOP_ID || (isOpenAt(shop, now));
  // Night prices: every price shown is the price right now; the customer is told why.
  for (const m of items || []) { const p = nightPrice(m, shop.night_price, now); if (p !== m.price) { m.day_price = m.price; m.price = p; } }
  shop.night = nightNote(shop.night_price, now);
  shop.waReady = !!(process.env.WHATSAPP_TOKEN && process.env.WHATSAPP_PHONE_NUMBER_ID); // "WhatsApp me when it's ready"
  delete shop.night_price;
  const hours = { open, opensNext: open ? "" : nextOpening(shop, now), next: open ? null : nextOpeningParts(shop, now), text: hoursText(shop) };

  // Cached at Vercel's edge for 15 s: in a rush, hundreds of phones opening the menu
  // cost one server call per 15 s instead of one each. Menu edits show within ~15 s.
  // A paused shop (plan not paid) shows the "ordering is paused" message, like the owner's own pause.
  // Online payment off (the shop's Cashfree account has a problem): customers are sent to the counter.
  shop.online_pay_down = payDown === true;
  shop.upi_direct = shop.payment_mode === "cashfree" && !shop.online_pay_down && !(await upiOffP); // false: go straight to Cashfree's page
  // Wallet: UPI top-up only to the shop's own account (or test mode); otherwise customers pay cash at the counter.
  // Wallet off (or shop paused) but customers still hold money: show "👛 Wallet: get your money back".
  if (!shop.wallet_on || shop.suspended) shop.wallet_closed = (walletR?.count || 0) > 0;
  if (shop.wallet_on && !shop.suspended) shop.wallet_upi = !shop.online_pay_down && (shop.payment_mode === "test" || (shop.payment_mode === "cashfree" && !(await topupRoute(db, shop).catch(() => ({ error: 1 }))).error));
  if (shop.online_pay_down) shop.allow_cash = true;
  // Business details shown at the bottom of the menu (payment companies check these on the shop's page).
  shop.contact = { name: shop.bill_name || shop.name, address: shop.bill_address || shop.area || "", phone: shop.bill_phone || "" }; // only the number the owner chose for bills, never their private number
  shop.geoGuard = guardOn(shop); // the phone sends its location with the order; the shop's own spot stays private
  const { suspended, owner_id, cf_vendor_id, cf_vendor_status, bill_name, bill_address, bill_phone, owner_phone, geo_guard, geo_lat, geo_lng, ...publicShop } = shop;
  if (suspended) publicShop.accepting_orders = false;
  // Offers & festivals: the ones on now, or starting within 2 days (shown as "starts in…"). Before update 071: none.
  const soon = new Date(Date.now() + 2 * 86400000).toISOString();
  const offersR = await offersP;
  const offerRows = offersR.error ? [] : offersR.data || []; // no offers table yet (update 071): none
  const offers = (offerRows || []).filter((o) => !o.starts_at || o.starts_at <= soon).slice(0, 10);
  return NextResponse.json(
    { shop: publicShop, items, popular: popularItemIds(today || []), suggest, hours, offers },
    // Cached only 3 seconds, so the owner's changes (sold out, counter only, prices) show almost at once.
    // An empty menu (a shop still being set up) is never cached, so items show the moment they're added.
    { headers: { "Cache-Control": items.length ? "public, max-age=0, s-maxage=3" : "no-store" } },
  );
}
