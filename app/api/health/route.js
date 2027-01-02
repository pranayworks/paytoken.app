import { NextResponse, after } from "next/server";
import { claim } from "@/lib/alerts";
import { paymentWatch } from "@/lib/watch";
import { counterSweep } from "@/lib/counterSweep";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { DEMO_PATH } from "@/lib/site";
import { emailConfigured } from "@/lib/googleScript";

export const dynamic = "force-dynamic";
export const maxDuration = 20;

const site = () => (process.env.NEXT_PUBLIC_SITE_URL || "https://paytoken-app.vercel.app").replace(/\/+$/, "");
const within = (ms, p, what) => Promise.race([p, new Promise((_, no) => setTimeout(() => no(new Error(`${what}: no answer in ${ms / 1000}s`)), ms))]);

// Checked every minute by Sentry. 200 = everything fine; 503 = something is broken, and the reply says exactly what
// (Sentry saves the reply on the alert, so the email shows which check failed).
export async function GET() {
  const started = Date.now();
  const db = supabaseAdmin();
  const results = {};
  const check = async (name, fn) => {
    const t = Date.now();
    try { const note = await fn(); results[name] = { ok: true, ms: Date.now() - t, ...(note ? { note } : {}) }; }
    catch (e) { results[name] = { ok: false, ms: Date.now() - t, error: String(e?.message || e).slice(0, 160) }; }
  };
  const table = (name, cols) => check(`table ${name}`, async () => {
    const { error } = await within(6000, db.from(name).select(cols, { head: true, count: "exact" }).limit(1), name);
    if (error) throw new Error(/column|does not exist/i.test(error.message || "") ? `${error.message} (run the latest database update in Supabase)` : error.message || error.details || error.code || "database not answering");
  });
  const page = (path, mustSay) => check(`page ${path}`, async () => {
    const r = await within(8000, fetch(site() + path, { cache: "no-store", headers: { "x-paytoken-health": "1" } }), path);
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    if (mustSay) { const t = await r.text(); if (!t.includes(mustSay)) throw new Error(`page loaded but "${mustSay}" is missing`); }
  });

  await Promise.all([
    // Database answers and every main table (with its newest columns) is there.
    table("plans", "key"),
    table("shops", "id, owner_id, payment_mode, geo_guard, instagram, menu_filters"),
    table("menu_items", "id, shop_id, price, tags"),
    table("orders", "id, shop_id, status, amount"),
    table("shop_invites", "code, member_id"),
    table("shop_members", "id, phone"),
    table("staff_attendance", "id, left_early"),
    table("help_requests", "id, status"),
    // The pages people open most.
    page("/", "Paytoken"),
    page("/pricing", "₹"),
    page("/login", "Sign in"),
    // Every website page.
    page("/features", "Everything your counter needs"),
    page("/why-paytoken", "Why Paytoken"),
    page("/roadmap", "Roadmap"),
    page("/about", "About Paytoken"),
    page("/contact", "Contact us"),
    page("/refer", "Refer"),
    page("/privacy", "Privacy policy"),
    page("/terms", "Terms of service"),
    page("/refund-policy", "refund"),
    page("/shop-agreement", "Shop service agreement"),
    page("/sitemap.xml", "<urlset"),
    page(DEMO_PATH),
    // A shop's menu loads with items (the demo shop).
    check("demo menu API", async () => {
      const id = DEMO_PATH.split("/").pop();
      const r = await within(8000, fetch(`${site()}/api/shops/${id}/menu`, { cache: "no-store" }), "menu");
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      const j = await r.json();
      if (!Array.isArray(j.items) || j.items.length === 0) throw new Error("menu has no items");
    }),
  ]);
  // Warnings: shown in the reply, but they don't count as "down".
  const warnings = [];
  // Database updates the owner runs by hand: the app works without them (older features only), so they're warnings.
  const UPDATES = [
    ["041 item refunds", "orders", "refunded_amount"], ["042 customer extras", "orders", "loyalty_key"], ["043 counter clean-up", "orders", "no_show"],
    ["044 staff breaks", "staff_attendance", "breaks"], ["045 stock", "stock_moves", "id"], ["046 night prices", "shops", "night_price"],
    ["047 WhatsApp ready alert", "orders", "notify_phone"], ["048 WhatsApp orders", "shops", "wa_order_phone"], ["049 today's special", "shops", "wa_special"],
    ["050 staff performance", "orders", "ready_by"],
    ["051 WhatsApp extras (spoon, tissue)", "orders", "request_note"],
    ["052 Demo dashboard", "shops", "is_demo"],
    ["053 Shop photo and table requests", "shops", "cover_url"],
    ["054 Staff order alerts", "staff_push_subs", "id"],
    ["055 Add to my token", "orders", "parent_id"],
    ["056 Cash only switch", "shops", "upi_paused"],
    ["058 Prepaid wallet", "shops", "wallet_on"],
    ["059 Wallet money back", "wallet_refunds", "bonus_void"],
    ["060 Shop messages", "orders", "shop_msgs"],
    ["061 WhatsApp alerts", "shops", "wa_alerts"],
    ["064 Extras (Swiggy/Zomato, tips, comeback)", "shops", "tips_on"],
    ["065 UPI plan payments", "plan_upi_claims", "utr"],
    ["066 Owner verification", "shop_kyc", "id_last4"],
    ["067 Customer menu style", "shops", "menu_opts"],
    ["068 Game scores", "game_scores", "score"],
    ["070 Reward points + Ready step", "shops", "points_on"],
    ["071 Offers & festivals", "shop_offers", "kind"],
    ["072 Team phone alerts", "team_push_subs", "endpoint"],
    ["073 Food courts", "food_courts", "slug"],
  ];
  const missing = [];
  await Promise.all(UPDATES.map(async ([name, tbl, col]) => {
    try {
      const { error } = await within(6000, db.from(tbl).select(col, { head: true, count: "exact" }).limit(1), name);
      if (error && /column|does not exist|relation|schema cache/i.test(error.message || "")) missing.push(name);
    } catch { /* slow answer: not a missing update */ }
  }));
  if (missing.length) warnings.push(`Database updates not run yet: ${missing.sort().join(", ")}. Run them in Supabase → SQL Editor.`);
  if (!emailConfigured()) warnings.push("Emails can't be sent: add GMAIL_USER and GMAIL_APP_PASSWORD in Vercel.");
  if (!process.env.CASHFREE_CLIENT_ID || !process.env.CASHFREE_CLIENT_SECRET) warnings.push("Paytoken's own Cashfree keys are not set (plan payments).");

  if (!process.env.CRON_SECRET) warnings.push("Daily jobs (backup, morning report, renewals) can't run: add CRON_SECRET in Vercel.");
  // Payment watch: at most every 5 minutes, after this reply is sent.
  after(async () => { try { if (await claim(db, "payment-watch", 5)) await paymentWatch(db); } catch {} });
  // Counter clean-up every 5 minutes: cash orders nobody came for, tokens nobody handed over, no cash count at closing.
  after(async () => { try { if (await claim(db, "counter-sweep", 5)) await counterSweep(db); } catch {} });

  const failed = Object.entries(results).filter(([, v]) => !v.ok).map(([k, v]) => `${k}: ${v.error}`);
  const body = { ok: failed.length === 0, failed, warnings, ms: Date.now() - started, checks: results };
  return NextResponse.json(body, { status: failed.length ? 503 : 200, headers: { "Cache-Control": "no-store" } });
}
