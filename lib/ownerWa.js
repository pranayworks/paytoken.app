import "server-only";
import { sendTemplate } from "@/lib/whatsapp";
import { hasFeature } from "@/lib/features";

const isMobile = (p) => /^[6-9]\d{9}$/.test(String(p || ""));
// Meta needs one approved template: Utility, name paytoken_owner_alert (or WHATSAPP_ALERT_TEMPLATE), body with
// {{1}} = shop name and {{2}} = the alert, e.g. "🔔 Paytoken alert for {{1}}: {{2}}".
export const alertTemplate = () => process.env.WHATSAPP_ALERT_TEMPLATE || "paytoken_owner_alert";

// One WhatsApp alert to the shop owner, only when they turned "WhatsApp alerts" on in Settings and their plan has
// WhatsApp messages. Goes to the daily-summary number, else the owner's phone. Never throws: { sent, error }.
export async function ownerWhatsApp(db, shopId, text) {
  try {
    const { data: shop, error } = await db.from("shops").select("id, name, owner_phone, summary_phone, wa_alerts, features").eq("id", shopId).maybeSingle();
    if (error || !shop) return { sent: false, error: error ? "update 061 not run" : "no shop" };
    if (!shop.wa_alerts) return { sent: false, error: "off" };
    if (!hasFeature(shop, "wa_summary")) return { sent: false, error: "plan" };
    const phone = isMobile(shop.summary_phone) ? shop.summary_phone : isMobile(shop.owner_phone) ? shop.owner_phone : null;
    if (!phone) return { sent: false, error: "no number" };
    // WhatsApp template values can't hold new lines or long runs of spaces.
    const clean = (s, n) => String(s || "").replace(/\s+/g, " ").trim().slice(0, n);
    return await sendTemplate(phone, alertTemplate(), [clean(shop.name, 60), clean(text, 600)], process.env.WHATSAPP_ALERT_LANG || "en");
  } catch {
    return { sent: false, error: "failed" };
  }
}
