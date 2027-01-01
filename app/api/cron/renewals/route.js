import { NextResponse } from "next/server";
import { sendMorning } from "@/lib/morning";
import { selectCompat, writeCompat, missingColumn } from "@/lib/dbCompat";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { safeEqual } from "@/lib/secure";
import { indiaToday, addDays } from "@/lib/dates";
import { renewalsDue, whenText, niceDate } from "@/lib/renewal";
import { sendRenewal } from "@/lib/renewalSend";
import { logActivity } from "@/lib/activity";
import { logoImg } from "@/lib/leadEmail";
import { usageReport } from "@/lib/usage";
import { sendTeamEmail } from "@/lib/teamEmail";
import { recheck, deepCheck, isTeamOwner } from "@/lib/shopGateway";
import { graceDays } from "@/lib/planPay";
import { teamPush } from "@/lib/teamPush";
import { isDeletedShop } from "@/lib/deletedShop";
import { teamEmail } from "@/lib/teamEmail";
import { scriptConfigured, emailConfigured, scriptEmail } from "@/lib/googleScript";
import { planEmail } from "@/lib/ownerEmail";
import { ownerWhatsApp } from "@/lib/ownerWa";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

// Every morning at 10:00 India time (see vercel.json):
// 1) WhatsApps each client whose plan ends within 3 days (once per plan end date), if the WhatsApp API is set up.
// 2) Emails the team a list of plans ending soon or already ended, if Resend is set up.
export async function GET(req) {
  const secret = process.env.CRON_SECRET;
  const given = (req.headers.get("authorization") || "").replace(/^Bearer\s+/i, "");
  if (!secret || !safeEqual(given, secret)) return NextResponse.json({ error: "Not allowed" }, { status: 401 });
  // ☀️ The team's morning report goes out first (8:00 am India), whatever happens below.
  let morning = null;
  try { morning = await sendMorning(supabaseAdmin()); } catch (e) { morning = { ok: false, error: String(e?.message || e) }; }

  const db = supabaseAdmin();
  const today = indiaToday();
  const { data, error } = await selectCompat((c) => db.from("shops").select(c).not("paid_until", "is", null).limit(5000),
    "id, name, area, owner_id, owner_phone, plan_name, plan_amount, paid_until, suspended, renewal_reminded_for, autopay_status, admin_note, auto_paused_at, owner_notice_for, owner_notice_stage", ["autopay_status", "auto_paused_at", "owner_notice_for", "owner_notice_stage"]);
  // Before the database update is run, don't send anything: we couldn't remember who was already reminded.
  if (error) return NextResponse.json({ error: missingColumn(error) ? "Run the database update first" : "Could not load clients" }, { status: 500 });

  // Shops on AutoPay renew by themselves: no "please pay" message unless the charge failed and the plan ran out.
  const due = renewalsDue(data || [], today).filter((s) => !(s.autopay_status === "ACTIVE" && s.days_left >= 0));
  const result = { today, due: due.length, sent: 0, failed: 0, skipped: 0, emailed: false };
  for (const s of due) {
    if (s.reminded || s.days_left < 0 || !s.owner_phone) { result.skipped += 1; continue; }
    const out = await sendRenewal(s);
    if (out.sent) {
      result.sent += 1;
      s.reminded = true; s.autoSent = true;
      await db.from("shops").update({ renewal_reminded_for: s.paid_until, renewal_reminded_at: new Date().toISOString(), renewal_reminded_by: "Automatic" }).eq("id", s.id);
      await logActivity(db, null, { action: "Sent renewal reminder", type: "client", id: s.id, name: s.name, details: "Automatic WhatsApp" });
    } else if (out.error === "not configured") {
      result.skipped += 1;
    } else {
      result.failed += 1;
      console.error("renewal reminder failed", s.id, out.status, out.error);
    }
  }

  if (due.length) {
    const site = (process.env.NEXT_PUBLIC_SITE_URL || "").replace(/\/+$/, "");
    const rows = due.map((s) => `<tr>
      <td style="padding:8px 10px;border-bottom:1px solid #eee"><strong>${esc(s.name)}</strong><br><span style="color:#777">${esc(s.area || "")}</span></td>
      <td style="padding:8px 10px;border-bottom:1px solid #eee;color:${s.days_left < 0 ? "#b91c1c" : "#92400e"}">${esc(whenText(s.days_left))}<br><span style="color:#777">${esc(niceDate(s.paid_until))}</span></td>
      <td style="padding:8px 10px;border-bottom:1px solid #eee">${s.plan_amount ? `₹${Number(s.plan_amount).toLocaleString("en-IN")}` : "—"}</td>
      <td style="padding:8px 10px;border-bottom:1px solid #eee">${s.autoSent ? "✅ WhatsApp sent today" : s.reminded ? "Reminded earlier" : "⚠️ Not reminded yet"}</td></tr>`).join("");
    // Resend if set up, otherwise your Gmail through the Google Sheet's script.
    result.emailed = await sendTeamEmail({
      key: `renewals-${today}`,
      subject: `🔔 ${due.length} client plan${due.length === 1 ? "" : "s"} to renew (${niceDate(today)})`,
      html: `<div style="font-family:Arial,sans-serif;max-width:640px;margin:auto"><div style="background:#E8344F;padding:14px 16px;border-radius:10px 10px 0 0">${logoImg()}</div><h2 style="margin:12px 0">Plans to renew</h2>
        <table style="border-collapse:collapse;width:100%;font-size:14px">${rows}</table>
        <p><a href="${esc(site)}/admin/clients" style="display:inline-block;background:#CC1F3C;color:#fff;text-decoration:none;font-weight:700;padding:10px 16px;border-radius:8px">Open Clients</a></p></div>`,
    });
  }
  // Storage check: email the team when the database or photo storage is 70% full (once a day while it stays so).
  try {
    const { data: u } = await db.rpc("system_usage");
    if (u) {
      const r = usageReport(u);
      result.storage = { db: r.db.pct, files: r.files.pct };
      if (r.worst !== "ok") {
        const lines = [`Database: ${r.db.text} (${r.db.pct}%)`, `Photos and files: ${r.files.text} (${r.files.pct}%)`,
          r.monthsLeft !== null ? `At the last 30 days' pace, the database fills in about ${r.monthsLeft} months.` : "",
          r.plan === "Supabase Free" ? "Upgrade the Supabase project (Mumbai) to Pro: 8 GB database, 100 GB files." : "Add more disk in Supabase, or ask Claude to archive old orders."].filter(Boolean);
        result.storageEmailed = await sendTeamEmail({
          key: `usage-${today}`,
          subject: `${r.worst === "critical" ? "🚨" : "⚠️"} Paytoken storage ${Math.max(r.db.pct, r.files.pct)}% full`,
          html: `<div style="font-family:Arial,sans-serif;max-width:640px;margin:auto"><div style="background:#E8344F;padding:14px 16px;border-radius:10px 10px 0 0">${logoImg()}</div>
            <h2 style="margin:12px 0;color:${r.worst === "critical" ? "#b91c1c" : "#92400e"}">Storage is getting full (${r.plan})</h2>
            ${lines.map((l) => `<p style="margin:6px 0;font-size:15px">${esc(l)}</p>`).join("")}
            <p><a href="https://supabase.com/dashboard/org/_/usage" style="display:inline-block;background:#CC1F3C;color:#fff;text-decoration:none;font-weight:700;padding:10px 16px;border-radius:8px">Open Supabase usage</a></p></div>`,
        });
      }
    }
  } catch { /* storage check is a bonus; renewals above already ran */ }
  // Plan emails to shop owners, from your Gmail (Google script): 3 days before the end ("due") and the day after
  // ("ended"). Each goes once per plan end date. Not for AutoPay shops before the end (AutoPay pays it), the demo shop, or deleted shops.
  if (scriptConfigured()) {
    result.ownerEmails = 0;
    for (const s of data || []) {
      if (!s.paid_until || s.suspended || !(Number(s.plan_amount) > 0) || isDeletedShop(s) || isTeamOwner(s.owner_id)) continue;
      const days = Math.round((new Date(s.paid_until) - new Date(today)) / 86400000);
      const stage = days >= 0 && days <= 3 ? (s.autopay_status === "ACTIVE" ? null : "due") : days < 0 ? "ended" : null;
      if (stage && (await ownerNotice(db, s, stage))) result.ownerEmails += 1;
    }
  }

  // Unpaid plans: a shop still unpaid PAUSE_AFTER_DAYS (default 3) days after its plan ended is paused by itself.
  // Customers then see "not taking QR orders"; the owner sees why and can pay with "Pay now", which switches it back on.
  // Never Paytoken's own demo shop, a deleted shop, or a shop already paused.
  try {
    const grace = graceDays();
    const cutoff = addDays(today, -grace);
    // A shop that says it paid by UPI to Paytoken (waiting for the team to confirm) is not paused meanwhile.
    const { data: claims, error: clErr } = await db.from("plan_upi_claims").select("shop_id").eq("status", "pending");
    const claimed = new Set(clErr ? [] : (claims || []).map((c) => c.shop_id));
    const toPause = (data || []).filter((s) => !s.suspended && s.paid_until && s.paid_until < cutoff && !isDeletedShop(s) && !isTeamOwner(s.owner_id) && !claimed.has(s.id));
    const paused = [];
    for (const s of toPause) {
      const { error: pErr } = await writeCompat((row) => db.from("shops").update(row).eq("id", s.id).eq("suspended", false), { suspended: true, auto_paused_at: new Date().toISOString() }, ["auto_paused_at"]);
      if (pErr) continue;
      paused.push(s);
      s.suspended = true;
      await ownerNotice(db, s, "paused");
      await ownerWhatsApp(db, s.id, `⏸️ QR orders are paused because your Paytoken plan wasn't paid. Open Paytoken and tap Pay now to switch them back on straight away.`);
      await logActivity(db, null, { action: "Paused automatically", type: "client", id: s.id, name: s.name, details: `Plan ended ${niceDate(s.paid_until)} and was not paid within ${grace} days` });
    }
    result.autoPaused = paused.length;
    if (paused.length) {
      result.pausedEmailed = await sendTeamEmail({
        key: `autopause-${today}`,
        subject: `⏸️ ${paused.length} shop${paused.length === 1 ? "" : "s"} paused for an unpaid plan`,
        html: teamEmail({ title: "Paused automatically (plan not paid)", tone: "bad", shopId: paused[0].id,
          lines: [...paused.map((s) => `${s.name}${s.area ? ` (${s.area})` : ""}: plan ended ${niceDate(s.paid_until)}${s.plan_amount ? `, ₹${Number(s.plan_amount).toLocaleString("en-IN")}` : ""}`),
            "Their QR ordering is off. Each owner can tap \"Pay now\" on their dashboard; the shop switches back on by itself when the payment arrives."] }),
      });
    }
  } catch { /* the pause is a bonus; reminders above already ran */ }

  // Every shop's own Cashfree account: checked each morning (and also whenever a payment fails or the owner opens Settings).
  // A newly broken one emails the team; a fixed one turns back on by itself.
  try {
    const { data: gws } = await db.from("shop_gateways").select("*").limit(2000);
    if (gws?.length) {
      const { data: names } = await db.from("shops").select("id, name, owner_phone").in("id", gws.map((g) => g.shop_id));
      const shopOf = Object.fromEntries((names || []).map((n) => [n.id, n]));
      // Shops that took a real UPI payment in the last day are clearly working: a quick key check is enough.
      // The others get the full no-charge check (can this account create a payment, is UPI on) before they open.
      const { data: recentPaid } = await db.from("orders").select("shop_id").eq("payment_mode", "cashfree").in("status", ["paid", "handed_over"])
        .gte("paid_at", new Date(Date.now() - 86400000).toISOString()).in("shop_id", gws.map((g) => g.shop_id)).limit(5000);
      const working = new Set((recentPaid || []).map((o) => o.shop_id));
      result.gateways = { checked: 0, down: 0, deep: 0 };
      for (let i = 0; i < gws.length; i += 5) {
        await Promise.all(gws.slice(i, i + 5).map((g) => {
          const shop = shopOf[g.shop_id] || { id: g.shop_id, name: "" };
          if (working.has(g.shop_id)) return recheck(db, g, shop.name || "").catch(() => null);
          result.gateways.deep += 1;
          return deepCheck(db, g, shop).catch(() => null);
        }));
      }
      result.gateways.checked = gws.length;
      result.gateways.down = gws.filter((g) => g.status === "down").length;
    }
  } catch { /* the check is a bonus */ }
  // Morning buzz for the team: follow-ups due today (and overdue ones), so no shop is forgotten.
  try {
    const { data: due } = await db.from("prospects").select("shop_name, next_follow_up").lte("next_follow_up", indiaToday()).not("status", "in", "(won,lost)").limit(100);
    if (due?.length) await teamPush(db, { title: `📅 ${due.length} follow-up${due.length === 1 ? "" : "s"} due today`, body: due.slice(0, 4).map((d) => d.shop_name).join(", ") + (due.length > 4 ? "…" : ""), url: "/admin/visits", tag: "followups" });
  } catch { /* never stop the daily run for an alert */ }
  return NextResponse.json({ ...result, morning });
}

const STAGES = ["due", "ended", "paused"];
// Emails the owner one plan notice, unless that one (or a later one) was already sent for this plan end date.
async function ownerNotice(db, shop, stage) {
  if (!emailConfigured() || !shop.owner_id) return false;
  if (shop.owner_notice_for === shop.paid_until && STAGES.indexOf(shop.owner_notice_stage) >= STAGES.indexOf(stage)) return false;
  const { data: u } = await db.auth.admin.getUserById(shop.owner_id);
  const to = u?.user?.email;
  if (!to) return false;
  const { subject, html } = planEmail(shop, stage);
  const r = await scriptEmail(to, subject, html);
  if (!r.ok) return false;
  await writeCompat((row) => db.from("shops").update(row).eq("id", shop.id), { owner_notice_for: shop.paid_until, owner_notice_stage: stage }, ["owner_notice_for", "owner_notice_stage"]);
  shop.owner_notice_for = shop.paid_until; shop.owner_notice_stage = stage;
  await logActivity(db, null, { action: "Emailed plan reminder", type: "client", id: shop.id, name: shop.name, details: `${stage} → ${to}` });
  return true;
}
