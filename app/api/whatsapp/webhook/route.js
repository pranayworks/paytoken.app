import { NextResponse, after } from "next/server";
import { createHmac } from "node:crypto";
import { safeEqual } from "@/lib/secure";
import { handleWaMessage } from "@/lib/waBot";

export const dynamic = "force-dynamic";

// Order on WhatsApp through Paytoken's own WhatsApp number (Meta WhatsApp Cloud API).
// A customer who taps "Order on WhatsApp" on their token sends "Hi <shop> (PT-xxxxxxxx)"; we reply with that shop's
// menu link and remember the shop (by a one-way code of their number). Next time a plain "Hi" is enough.
// Needs in Vercel: WHATSAPP_TOKEN, WHATSAPP_PHONE_NUMBER_ID, WHATSAPP_APP_SECRET, WHATSAPP_VERIFY_TOKEN, WHATSAPP_ORDER_NUMBER.


// Meta checks the webhook once when it's set up.
export async function GET(req) {
  const q = new URL(req.url).searchParams;
  const want = process.env.WHATSAPP_VERIFY_TOKEN || "";
  if (q.get("hub.mode") === "subscribe" && want && safeEqual(q.get("hub.verify_token") || "", want)) {
    return new NextResponse(q.get("hub.challenge") || "", { status: 200, headers: { "Content-Type": "text/plain" } });
  }
  return new NextResponse("Forbidden", { status: 403 });
}

export async function POST(req) {
  const secret = process.env.WHATSAPP_APP_SECRET;
  if (!secret) return NextResponse.json({ error: "Not set up" }, { status: 503 });
  const raw = await req.text();
  const sig = req.headers.get("x-hub-signature-256") || "";
  const want = `sha256=${createHmac("sha256", secret).update(raw).digest("hex")}`;
  if (!safeEqual(sig, want)) return NextResponse.json({ error: "Bad signature" }, { status: 401 });
  let body;
  try { body = JSON.parse(raw); } catch { return NextResponse.json({ error: "Bad body" }, { status: 400 }); }

  const ours = process.env.WHATSAPP_PHONE_NUMBER_ID || "";
  const messages = [];
  for (const entry of Array.isArray(body?.entry) ? body.entry : []) {
    for (const change of Array.isArray(entry?.changes) ? entry.changes : []) {
      const v = change?.value || {};
      if (ours && v.metadata?.phone_number_id && v.metadata.phone_number_id !== ours) continue; // another number
      for (const m of Array.isArray(v.messages) ? v.messages : []) if (m?.from && m?.id) messages.push(m);
    }
  }
  // Reply after answering Meta (it wants a quick 200, and retries otherwise).
  if (messages.length) after(async () => { for (const m of messages.slice(0, 20)) { try { await handleWaMessage(m); } catch {} } });
  return NextResponse.json({ ok: true });
}
