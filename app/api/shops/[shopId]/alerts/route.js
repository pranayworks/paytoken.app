import { NextResponse } from "next/server";
import webpush from "web-push";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { isUuid } from "@/lib/format";
import { shopUser } from "@/lib/accounts";
import { cleanSub, vapidKeys } from "@/lib/push";
import { cleanText } from "@/lib/secure";

export const dynamic = "force-dynamic";
const fail = (error, status = 400) => NextResponse.json({ error }, { status });
const ROLES = ["owner", "manager", "cashier", "waiter", "kitchen"];

async function who(req, shopId) {
  if (!isUuid(shopId)) return { err: fail("Not found", 404) };
  const db = supabaseAdmin();
  const me = await shopUser(req, db, shopId).catch(() => null);
  if (!me) return { err: fail("Please sign in again.", 401) };
  if (!ROLES.includes(me.role)) return { err: fail("Not allowed", 403) };
  return { db, me };
}

// POST { sub, device, test? } — this phone gets a buzz for every new paid order (even locked or closed).
// test: true sends a sample alert right away, so staff can hear it.
export async function POST(req, { params }) {
  const { shopId } = await params;
  const w = await who(req, shopId);
  if (w.err) return w.err;
  const b = await req.json().catch(() => null);
  const sub = cleanSub(b?.sub);
  if (!sub) return fail("This phone can't get alerts. Please open the page in Chrome.");
  const { error } = await w.db.from("staff_push_subs").upsert({
    shop_id: shopId, user_id: w.me.user.id, endpoint: sub.endpoint, sub, device: cleanText(b?.device, 80), fails: 0,
  }, { onConflict: "shop_id,endpoint" });
  if (error) return fail(/staff_push_subs/.test(error.message || "") ? "Order alerts need database update 054. Ask Paytoken to run it." : "Could not turn on alerts. Please try again.", 503);
  if (b?.test) {
    const keys = await vapidKeys(w.db);
    try {
      await webpush.sendNotification(sub, JSON.stringify({ title: "🔔 Order alerts are ON", body: "This phone will ring for every new paid order, even when locked.", tag: "alert-test", url: `/dashboard/${shopId}/kot`, kind: "order" }), {
        vapidDetails: { subject: "mailto:team@paytoken.app", publicKey: keys.publicKey, privateKey: keys.privateKey }, TTL: 120, urgency: "high",
      });
    } catch { return NextResponse.json({ ok: true, testFailed: true }); } // saved; only the test didn't arrive (the phone still keeps alerts on)
  }
  return NextResponse.json({ ok: true });
}

// DELETE { endpoint } — stop alerts on this phone.
export async function DELETE(req, { params }) {
  const { shopId } = await params;
  const w = await who(req, shopId);
  if (w.err) return w.err;
  const b = await req.json().catch(() => null);
  if (typeof b?.endpoint !== "string" || b.endpoint.length > 800) return fail("Invalid request");
  await w.db.from("staff_push_subs").delete().eq("shop_id", shopId).eq("endpoint", b.endpoint);
  return NextResponse.json({ ok: true });
}
