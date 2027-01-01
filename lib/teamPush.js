import "server-only";
import webpush from "web-push";
import { vapidKeys } from "@/lib/push";

// Buzzes every Paytoken team phone that turned on alerts (bell → Phone alerts). Never throws, never blocks the
// caller for long: a shop's or a customer's request must not fail because an alert could not go out.
// payload: { title, body, url, tag }
export async function teamPush(db, payload) {
  try {
    const { data: subs, error } = await db.from("team_push_subs").select("endpoint, sub, fails").limit(50);
    if (error || !subs?.length) return 0;
    const keys = await vapidKeys(db);
    if (!keys) return 0;
    const body = JSON.stringify({ title: String(payload.title || "Paytoken").slice(0, 120), body: String(payload.body || "").slice(0, 240), url: payload.url || "/admin", tag: payload.tag || "team", kind: "team" });
    let sent = 0;
    await Promise.all(subs.map(async (s) => {
      try {
        await webpush.sendNotification(s.sub, body, { vapidDetails: { subject: "mailto:team@paytoken.app", publicKey: keys.publicKey, privateKey: keys.privateKey }, TTL: 3600, urgency: "high", timeout: 5000 });
        sent += 1;
        if (s.fails) await db.from("team_push_subs").update({ fails: 0 }).eq("endpoint", s.endpoint);
      } catch (e) {
        // 404/410: the phone turned alerts off or reinstalled the browser: forget it. Other errors: try again later.
        if (e?.statusCode === 404 || e?.statusCode === 410 || (s.fails || 0) >= 20) await db.from("team_push_subs").delete().eq("endpoint", s.endpoint);
        else await db.from("team_push_subs").update({ fails: (s.fails || 0) + 1 }).eq("endpoint", s.endpoint);
      }
    }));
    return sent;
  } catch { return 0; }
}
