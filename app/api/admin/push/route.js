import { NextResponse } from "next/server";
import webpush from "web-push";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { isPlatformAdmin } from "@/lib/admin";
import { cleanSub, vapidKeys } from "@/lib/push";
import { cleanText } from "@/lib/secure";

export const dynamic = "force-dynamic";
const fail = (error, status = 400) => NextResponse.json({ error }, { status });

// POST { sub, device, test? } — this phone gets team alerts (demo requests, verifications, Help, visits).
export async function POST(req) {
  const me = await isPlatformAdmin(req);
  if (!me) return fail("Only the Paytoken team", 403);
  const b = await req.json().catch(() => null);
  const sub = cleanSub(b?.sub);
  if (!sub) return fail("This phone can't get alerts. Please open the page in Chrome.");
  const db = supabaseAdmin();
  const { error } = await db.from("team_push_subs").upsert({ endpoint: sub.endpoint, user_id: me.id, sub, device: cleanText(b?.device, 80), fails: 0 }, { onConflict: "endpoint" });
  if (error) return fail(/team_push_subs/.test(error.message || "") ? "Phone alerts need database update 072. Run it in Supabase first." : "Could not turn on alerts. Please try again.", 503);
  if (b?.test) {
    const keys = await vapidKeys(db);
    try {
      await webpush.sendNotification(sub, JSON.stringify({ title: "🔔 Team alerts are ON", body: "This phone will buzz for demo requests, verifications, Help tickets and visits.", tag: "team-test", url: "/admin", kind: "team" }), {
        vapidDetails: { subject: "mailto:team@paytoken.app", publicKey: keys.publicKey, privateKey: keys.privateKey }, TTL: 120, urgency: "high",
      });
    } catch { return NextResponse.json({ ok: true, testFailed: true }); }
  }
  return NextResponse.json({ ok: true });
}

// DELETE { endpoint } — stop team alerts on this phone.
export async function DELETE(req) {
  if (!(await isPlatformAdmin(req))) return fail("Only the Paytoken team", 403);
  const b = await req.json().catch(() => null);
  if (typeof b?.endpoint !== "string" || b.endpoint.length > 800) return fail("Invalid request");
  await supabaseAdmin().from("team_push_subs").delete().eq("endpoint", b.endpoint);
  return NextResponse.json({ ok: true });
}
