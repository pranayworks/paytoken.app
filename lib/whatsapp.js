import "server-only";

// Sends a pre-approved WhatsApp template through Meta's WhatsApp Cloud API.
// Needs WHATSAPP_TOKEN and WHATSAPP_PHONE_NUMBER_ID (from Meta for Developers → WhatsApp → API setup).
// Never throws: returns { sent, status, error }.
export async function sendTemplate(phone10, templateName, values, lang = "en") {
  const token = process.env.WHATSAPP_TOKEN;
  const phoneId = process.env.WHATSAPP_PHONE_NUMBER_ID;
  if (!token || !phoneId) return { sent: false, error: "not configured" };
  const version = process.env.WHATSAPP_API_VERSION || "v23.0";
  try {
    const res = await fetch(`https://graph.facebook.com/${version}/${phoneId}/messages`, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        messaging_product: "whatsapp",
        to: `91${phone10}`,
        type: "template",
        template: {
          name: templateName,
          language: { code: lang },
          components: [{ type: "body", parameters: values.map((v) => ({ type: "text", text: String(v).slice(0, 200) })) }],
        },
      }),
      signal: AbortSignal.timeout(8000),
    });
    const body = await res.json().catch(() => ({}));
    return { sent: res.ok, status: res.status, error: res.ok ? "" : body?.error?.message || "send failed" };
  } catch (e) {
    return { sent: false, error: "network" };
  }
}

// Sends one message to a customer who wrote to us (no template needed within 24 hours of their message).
// `to` is the number exactly as WhatsApp gave it (country code, digits only). Never throws.
async function sendWa(to, payload) {
  const token = process.env.WHATSAPP_TOKEN;
  const phoneId = process.env.WHATSAPP_PHONE_NUMBER_ID;
  if (!token || !phoneId) return { sent: false, error: "not configured" };
  if (!/^\d{8,15}$/.test(String(to || ""))) return { sent: false, error: "bad number" };
  const version = process.env.WHATSAPP_API_VERSION || "v23.0";
  try {
    const res = await fetch(`https://graph.facebook.com/${version}/${phoneId}/messages`, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify({ messaging_product: "whatsapp", recipient_type: "individual", to: String(to), ...payload }),
      signal: AbortSignal.timeout(8000),
    });
    const body = await res.json().catch(() => ({}));
    return { sent: res.ok, status: res.status, error: res.ok ? "" : body?.error?.message || "send failed" };
  } catch {
    return { sent: false, error: "network" };
  }
}
export const sendText = (to, text) => sendWa(to, { type: "text", text: { preview_url: true, body: String(text).slice(0, 4000) } });
// A tap menu ("list" message): see botMenu in lib/waOrder.js.
export const sendInteractive = (to, interactive) => sendWa(to, { type: "interactive", interactive });
