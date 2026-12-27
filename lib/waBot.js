import "server-only";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { selectCompat } from "@/lib/dbCompat";
import { hasFeature } from "@/lib/features";
import { waPhoneKey } from "@/lib/secrets";
import { sendText } from "@/lib/whatsapp";
import { parseShopCode, codeRange, menuLink, botReply, botUnknown } from "@/lib/waOrder";

// Replies to one incoming WhatsApp message on Paytoken's number (see app/api/whatsapp/webhook).
const site = () => (process.env.NEXT_PUBLIC_SITE_URL || "https://paytoken-app.vercel.app").replace(/\/+$/, "");
const REPLY_GAP_MS = 60000; // at most one reply a minute to the same customer (stops loops and floods)

const textOf = (m) =>
  m.type === "text" ? m.text?.body : m.type === "button" ? m.button?.text : m.type === "interactive" ? m.interactive?.button_reply?.title || m.interactive?.list_reply?.title : "";

export async function handleWaMessage(m, db = supabaseAdmin()) {
  const from = String(m.from || "");
  if (!/^\d{8,15}$/.test(from)) return;
  const key = await waPhoneKey(db, from);
  if (!key) return; // database update 042 not run
  const { data: row, error } = await db.from("wa_customers").select("shop_id, last_msg_id, replied_at").eq("phone_key", key).maybeSingle();
  if (error) return; // database update 048 not run
  if (row?.last_msg_id === m.id) return; // Meta sent the same message again

  const cols = "id, name, slug, suspended, features";
  let shop = null;
  const code = parseShopCode(textOf(m));
  if (code) {
    const [lo, hi] = codeRange(code);
    const { data } = await selectCompat((c) => db.from("shops").select(c).gte("id", lo).lte("id", hi).limit(2), cols, ["features", "suspended"]);
    if (data?.length === 1) shop = data[0];
  }
  if (!shop && row?.shop_id) {
    const { data } = await selectCompat((c) => db.from("shops").select(c).eq("id", row.shop_id).maybeSingle(), cols, ["features", "suspended"]);
    shop = data || null;
  }
  // A shop that's paused or no longer has WhatsApp ordering on its plan: say nothing rather than send a dead link.
  if (shop && (shop.suspended || !hasFeature(shop, "wa_order"))) return;

  if (!shop) {
    await sendText(from, botUnknown);
    return;
  }
  const sameShop = row?.shop_id === shop.id;
  if (sameShop && row?.replied_at && Date.now() - new Date(row.replied_at).getTime() < REPLY_GAP_MS) {
    await db.from("wa_customers").update({ last_msg_id: m.id }).eq("phone_key", key);
    return;
  }
  const res = await sendText(from, botReply(shop.name, menuLink(site(), shop)));
  const now = new Date().toISOString();
  await db.from("wa_customers").upsert({ phone_key: key, shop_id: shop.id, last_msg_id: m.id, replied_at: res.sent ? now : row?.replied_at || null, updated_at: now }, { onConflict: "phone_key" });
}
