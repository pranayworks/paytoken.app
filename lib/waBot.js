import "server-only";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { selectCompat } from "@/lib/dbCompat";
import { hasFeature } from "@/lib/features";
import { waPhoneKey } from "@/lib/secrets";
import { sendText, sendInteractive } from "@/lib/whatsapp";
import { hoursText, isOpenAt } from "@/lib/hours";
import { parseShopCode, codeRange, menuLink, botReply, botUnknown, botMenu, specialToday, specialLink, mapsLinkFor, MOBILE } from "@/lib/waOrder";

// Replies to one incoming WhatsApp message on Paytoken's number (see app/api/whatsapp/webhook).
const site = () => (process.env.NEXT_PUBLIC_SITE_URL || "https://paytoken-app.vercel.app").replace(/\/+$/, "");
const REPLY_GAP_MS = 60000; // at most one reply a minute to the same customer (stops loops and floods)

const textOf = (m) =>
  m.type === "text" ? m.text?.body : m.type === "button" ? m.button?.text : m.type === "interactive" ? m.interactive?.button_reply?.title || m.interactive?.list_reply?.title : "";
// The option the customer tapped in the menu (list or button), or "".
const tapOf = (m) => (m.type === "interactive" ? String(m.interactive?.list_reply?.id || m.interactive?.button_reply?.id || "") : "");
const rs = (n) => `₹${Number(n) % 1 === 0 ? Number(n) : Number(n).toFixed(2)}`;

const SHOP_COLS = "id, name, slug, suspended, features, opens_at, closes_at, closed_days, accepting_orders, geo_lat, geo_lng, bill_address, wa_order_phone, wa_special";
const OPTIONAL = ["features", "suspended", "geo_lat", "geo_lng", "bill_address", "wa_order_phone", "wa_special", "closed_days", "accepting_orders"];

// The answer to one tapped option (always text, with the menu link where it helps).
async function answer(db, shop, tap) {
  const link = menuLink(site(), shop);
  if (tap === "special") {
    const sp = specialToday(shop.wa_special);
    if (sp) {
      const { data } = await db.from("menu_items").select("id, name, price, available, counter_only").eq("shop_id", shop.id).in("id", sp.ids);
      const items = sp.ids.map((id) => (data || []).find((i) => i.id === id)).filter((i) => i && i.available !== false && !i.counter_only && Number(i.price) > 0);
      if (items.length) {
        return [`⭐ Today's special at ${shop.name}`, items.map((i) => `• ${i.name} – ${rs(i.price)}`).join("\n"), sp.note, `Order 👉 ${specialLink(site(), shop, items.map((i) => i.id))}`].filter(Boolean).join("\n\n");
      }
    }
    return `No special today. Here's the full menu 👉 ${link}`;
  }
  if (tap === "hours") {
    const open = isOpenAt(shop) && shop.accepting_orders !== false;
    return `🕒 ${shop.name}\n${hoursText(shop)}\n${open ? "✅ Open now" : "⏸️ Closed right now"}\n\nOrder 👉 ${link}`;
  }
  if (tap === "where") {
    const maps = mapsLinkFor(shop);
    const addr = String(shop.bill_address || "").trim();
    if (maps || addr) return [`📍 ${shop.name}`, addr, maps].filter(Boolean).join("\n");
  }
  if (tap === "call" && MOBILE.test(shop.wa_order_phone || "")) {
    const n = shop.wa_order_phone;
    return `📞 ${shop.name}: +91 ${n.slice(0, 5)} ${n.slice(5)}\nChat with the shop 👉 https://wa.me/91${n}`;
  }
  return botReply(shop.name, link); // "order", or an option this shop doesn't have any more
}

export async function handleWaMessage(m, db = supabaseAdmin()) {
  const from = String(m.from || "");
  if (!/^\d{8,15}$/.test(from)) return;
  const key = await waPhoneKey(db, from);
  if (!key) return; // database update 042 not run
  const { data: row, error } = await db.from("wa_customers").select("shop_id, last_msg_id, replied_at").eq("phone_key", key).maybeSingle();
  if (error) return; // database update 048 not run
  if (row?.last_msg_id === m.id) return; // Meta sent the same message again

  let shop = null;
  const code = parseShopCode(textOf(m));
  if (code) {
    const [lo, hi] = codeRange(code);
    const { data } = await selectCompat((c) => db.from("shops").select(c).gte("id", lo).lte("id", hi).limit(2), SHOP_COLS, OPTIONAL);
    if (data?.length === 1) shop = data[0];
  }
  if (!shop && row?.shop_id) {
    const { data } = await selectCompat((c) => db.from("shops").select(c).eq("id", row.shop_id).maybeSingle(), SHOP_COLS, OPTIONAL);
    shop = data || null;
  }
  // A shop that's paused or no longer has WhatsApp ordering on its plan: say nothing rather than send a dead link.
  if (shop && (shop.suspended || !hasFeature(shop, "wa_order"))) return;

  if (!shop) {
    await sendText(from, botUnknown);
    return;
  }
  const tap = tapOf(m);
  const now = new Date().toISOString();
  const save = (sent) => db.from("wa_customers").upsert({ phone_key: key, shop_id: shop.id, last_msg_id: m.id, replied_at: sent ? now : row?.replied_at || null, updated_at: now }, { onConflict: "phone_key" });

  if (tap) {
    // A tap on the menu: always answered (they asked for it), only the same message twice is skipped.
    const res = await sendText(from, await answer(db, shop, tap));
    await save(res.sent);
    return;
  }
  // "Hi" or any other text: the tap menu, at most once a minute (stops loops and floods).
  const sameShop = row?.shop_id === shop.id;
  if (sameShop && row?.replied_at && Date.now() - new Date(row.replied_at).getTime() < REPLY_GAP_MS) {
    await db.from("wa_customers").update({ last_msg_id: m.id }).eq("phone_key", key);
    return;
  }
  const menu = botMenu(shop.name, {
    special: !!specialToday(shop.wa_special),
    where: !!(mapsLinkFor(shop) || String(shop.bill_address || "").trim()),
    call: MOBILE.test(shop.wa_order_phone || ""),
  });
  let res = await sendInteractive(from, menu);
  if (!res.sent) res = await sendText(from, botReply(shop.name, menuLink(site(), shop))); // list refused: plain link
  await save(res.sent);
}
