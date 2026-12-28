import { NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { shopUser } from "@/lib/accounts";
import { isUuid } from "@/lib/format";
import { cleanText } from "@/lib/secure";
import { sendPush } from "@/lib/push";
import { SHOP_MSGS } from "@/lib/shopMsgs";

export const dynamic = "force-dynamic";
const fail = (error, status = 400) => NextResponse.json({ error }, { status });
const SITE = () => (process.env.NEXT_PUBLIC_SITE_URL || "https://paytoken-app.vercel.app").replace(/\/+$/, "");

// POST { key } or { text } — a follow-up message from the shop to this order's customer (owner or any staff).
// Saved on the order (shown on the token page) and sent to the customer's phone if they allowed alerts.
export async function POST(req, { params }) {
  const { shopId, orderId } = await params;
  if (!isUuid(shopId) || !isUuid(orderId)) return fail("Invalid request");
  const db = supabaseAdmin();
  const me = await shopUser(req, db, shopId).catch(() => null);
  if (!me || me.role === "none") return fail("Please sign in again.", 401);
  const b = await req.json().catch(() => ({}));
  const preset = SHOP_MSGS.find((m) => m.key === b.key);
  const text = preset ? preset.en : cleanText(b.text, 160);
  if (!text || text.length < 2) return fail("Write a short message.");
  const { data: o, error } = await db.from("orders").select("id, shop_id, token, status, access_code, push_sub, shop_msgs").eq("id", orderId).eq("shop_id", shopId).maybeSingle();
  if (error) return fail(/shop_msgs/.test(error.message || "") ? "Messages need database update 060. Ask Paytoken to run it." : "Could not send.", 503);
  if (!o) return fail("Order not found", 404);
  if (!["paid", "handed_over"].includes(o.status)) return fail("This order is not active.");
  const list = Array.isArray(o.shop_msgs) ? o.shop_msgs : [];
  if (list.length >= 10) return fail("Too many messages on this order.");
  const msg = { at: new Date().toISOString(), key: preset?.key || "", text };
  const { error: upErr } = await db.from("orders").update({ shop_msgs: [...list, msg] }).eq("id", o.id);
  if (upErr) return fail("Could not send.", 500);
  let pushed = false;
  if (o.push_sub) {
    pushed = await sendPush(db, o.push_sub, { title: `💬 Token #${o.token}`, body: text, url: `${SITE()}/s/${o.shop_id}/o/${o.id}?c=${o.access_code}`, tag: `msg-${o.id}` }).catch(() => false);
  }
  return NextResponse.json({ ok: true, pushed: !!pushed });
}
