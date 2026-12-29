import { NextResponse } from "next/server";
import { selectCompat, writeCompat, missingColumn } from "@/lib/dbCompat";
import { validPoint, RADIUS_CHOICES } from "@/lib/geo";
import { igHandle } from "@/lib/site";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { isPlatformAdmin } from "@/lib/admin";
import { cleanText } from "@/lib/secure";
import { isUuid } from "@/lib/format";
import { BUSINESS_TYPES, TYPE_KEYS } from "@/lib/businessTypes";
import { slugify, validSlug } from "@/lib/slug";
import { enableSandboxSplit, createVendor, getVendorStatus, vendorIdFor, cashfreeConfigured, createSubscription, getSubscription, cancelSubscription, subscriptionIdFor } from "@/lib/cashfree";
import { randomBytes } from "node:crypto";
import { AUTOPAY_COLS, autopayLabel } from "@/lib/autopay";
import { addMonths, addDays, indiaToday } from "@/lib/dates";
import { logActivity } from "@/lib/activity";
import { AGREEMENT_VERSION } from "@/lib/agreement";
import { accountFor, setPasswordLink } from "@/lib/accounts";
import { niceDate } from "@/lib/renewal";
import { sendRenewal } from "@/lib/renewalSend";
import { getPlans } from "@/lib/plansData";
import { FEATURE_KEYS, FEATURES, cleanFeatures } from "@/lib/features";
import { getGateway, isTeamOwner, maskId, keysProblem, saveGateway, recheck, deepCheck, SAVE_FAIL } from "@/lib/shopGateway";
import { canLockSecrets } from "@/lib/secretBox";
import { isDeletedShop } from "@/lib/deletedShop";
import { notePayment } from "@/lib/googleScript";
import { makeInvite } from "@/lib/invite";
import { walletSummary, refundEveryone } from "@/lib/wallet";

export const dynamic = "force-dynamic";
const fail = (message, status = 400) => NextResponse.json({ error: message }, { status });
const isEmail = (e) => typeof e === "string" && e.length <= 120 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e);
const isPhone = (p) => typeof p === "string" && /^[6-9]\d{9}$/.test(p);
const isDate = (d) => typeof d === "string" && /^\d{4}-\d{2}-\d{2}$/.test(d) && !Number.isNaN(new Date(d).getTime());
const site = () => (process.env.NEXT_PUBLIC_SITE_URL || "").replace(/\/+$/, "");

// GPS guard settings from the admin form: { lat, lng, radius, on }. Turning it on needs a location.
function geoPatch(g) {
  if (!g || typeof g !== "object") return { error: "Invalid shop location" };
  const lat = g.lat === "" || g.lat === null || g.lat === undefined ? null : Number(g.lat);
  const lng = g.lng === "" || g.lng === null || g.lng === undefined ? null : Number(g.lng);
  const has = lat !== null && lng !== null;
  if (has && !validPoint({ lat, lng })) return { error: "Shop location doesn't look right. Use \"Use my location\" at the shop, or paste a Google Maps link." };
  const radius = Number(g.radius || 100);
  if (!RADIUS_CHOICES.includes(radius)) return { error: "Pick a GPS guard distance" };
  if (g.on && !has) return { error: "Set the shop's location before turning on the GPS guard." };
  return { patch: { geo_lat: has ? lat : null, geo_lng: has ? lng : null, geo_radius_m: radius, geo_guard: !!g.on && has } };
}
const GEO_COLS = ["geo_guard", "geo_lat", "geo_lng", "geo_radius_m", "instagram"];
const NEW_SHOP_COLS = [...GEO_COLS, "owner_name", "auto_paused_at", "renewal_reminded_for", "renewal_reminded_at", "renewal_reminded_by", "billing_cycle", "plan_key", "features", ...AUTOPAY_COLS];
const COLS = "id, name, area, owner_id, business_type, slug, payment_mode, accepting_orders, plan_name, plan_amount, paid_until, suspended, owner_phone, admin_note, cf_vendor_id, cf_vendor_status, payout_last4, split_percent, created_at, renewal_reminded_for, renewal_reminded_at, renewal_reminded_by, billing_cycle, plan_key, features, auto_paused_at, owner_name, geo_guard, geo_lat, geo_lng, geo_radius_m, instagram, " + AUTOPAY_COLS.join(", ");

// Which plan (from Plans & pricing) and which features a shop gets. planKey "" = custom: features chosen by hand.
async function planFeatures(planKey, features) {
  if (planKey) {
    const { plans } = await getPlans();
    const plan = plans.find((p) => p.key === planKey && p.active !== false);
    if (!plan) return { error: "That plan doesn't exist any more. Pick another one." };
    // The plan's features, unless the team ticked a different set for this one shop.
    return { plan_key: plan.key, features: cleanFeatures(Array.isArray(features) ? features : plan.unlocks || []) };
  }
  return { plan_key: "", features: Array.isArray(features) ? cleanFeatures(features) : [...FEATURE_KEYS] };
}
const featureNames = (list) => (list || []).map((k) => FEATURES[k]?.label.split(" (")[0] || k).join(", ") || "core only";

async function uniqueSlug(db, base) {
  let s = validSlug(base) ? base : slugify(`${base}-shop`);
  if (!validSlug(s)) s = `shop-${Math.random().toString(36).slice(2, 8)}`;
  for (let i = 0; i < 50; i++) {
    const candidate = i === 0 ? s : `${s.slice(0, 36)}-${i + 1}`;
    const { data } = await db.from("shops").select("id").eq("slug", candidate).maybeSingle();
    if (!data) return candidate;
  }
  return `${s.slice(0, 30)}-${Date.now().toString(36)}`;
}

const ownerAccount = accountFor;
const welcomeLink = setPasswordLink;

async function ownerEmails(db) {
  const map = {};
  for (let page = 1; page <= 10; page++) {
    const { data, error } = await db.auth.admin.listUsers({ page, perPage: 1000 });
    if (error || !data?.users?.length) break;
    for (const u of data.users) map[u.id] = u.email || "";
    if (data.users.length < 1000) break;
  }
  return map;
}

// Clients list for the Paytoken team.
export async function GET(req) {
  if (!(await isPlatformAdmin(req))) return fail("Not allowed", 403);
  const db = supabaseAdmin();
  // Everything at once (one trip to the database each, in parallel), not one after another.
  const gwQuery = async () => {
    const r = await db.from("shop_gateways").select("shop_id, client_id, status, issue, detail, checked_at, down_since").limit(5000);
    return r.error ? db.from("shop_gateways").select("shop_id, client_id, status, issue, checked_at, down_since").limit(5000) : r; // before update 055
  };
  const [shopsRes, paysRes, emails, agreedRes, usageRows, gwRes, kycRes] = await Promise.all([
    selectCompat((c) => db.from("shops").select(c).order("created_at", { ascending: false }).limit(1000), COLS, NEW_SHOP_COLS),
    selectCompat((c) => db.from("client_payments").select(c).order("paid_on", { ascending: false }).limit(5000),
      "id, shop_id, amount, paid_on, method, note, invoice_seq, period_from, period_to, kind", ["invoice_seq", "period_from", "period_to", "kind"]),
    ownerEmails(db),
    // Shop agreement acceptances (skipped quietly until the database update adds the table).
    db.from("agreement_acceptances").select("shop_id, version, signer_name, accepted_at").order("accepted_at", { ascending: false }).limit(5000),
    db.rpc("client_usage").then((r) => r.data || [], () => []),
    // Shops' own Cashfree accounts (only status, never keys). Empty until database update 030.
    gwQuery(),
    // Owner verification status only (never photos). Empty until database update 066.
    db.from("shop_kyc").select("shop_id, status, owner_name, submitted_at, reject_reason").limit(5000).then((r) => r, () => ({ data: [] })),
  ]);
  const kyc = Object.fromEntries((kycRes?.data || []).map((k) => [k.shop_id, k]));
  const { data: shops, error } = shopsRes;
  if (error) return fail("Could not load clients", 500);
  const pays = paysRes.data;
  const agreement = {};
  for (const a of agreedRes.data || []) if (!agreement[a.shop_id]) agreement[a.shop_id] = a;
  const usage = Object.fromEntries((usageRows || []).map((u) => [u.shop_id, u]));
  const gws = gwRes.data;
  const gateway = Object.fromEntries((gws || []).map((g) => [g.shop_id, { status: g.status, issue: g.issue, detail: g.detail || "", checked_at: g.checked_at, down_since: g.down_since, client_id: maskId(g.client_id) }]));
  const byShop = {};
  for (const p of pays || []) (byShop[p.shop_id] ||= []).push(p);
  return NextResponse.json({
    today: indiaToday(),
    cashfree: cashfreeConfigured(),
    cashfreeEnv: process.env.CASHFREE_ENV === "production" ? "production" : "sandbox",
    whatsappApi: !!(process.env.WHATSAPP_TOKEN && process.env.WHATSAPP_PHONE_NUMBER_ID),
    agreementVersion: AGREEMENT_VERSION,
    clients: (shops || []).map((s) => ({ ...s, gateway: gateway[s.id] || null, team_shop: isTeamOwner(s.owner_id), agreement: agreement[s.id] || null, kyc: kyc[s.id] || null, usage: usage[s.id] || null, owner_email: emails[s.owner_id] || "", payments: byShop[s.id] || [], total_paid: (byShop[s.id] || []).reduce((n, p) => n + p.amount, 0) })),
  });
}

export async function POST(req) {
  const actor = await isPlatformAdmin(req);
  if (!actor) return fail("Not allowed", 403);
  const b = await req.json().catch(() => null);
  if (!b || typeof b.action !== "string") return fail("Invalid request");
  const db = supabaseAdmin();

  if (b.action === "create") {
    const res = await createClient(db, b);
    if (res.status === 200) {
      const out = await res.clone().json();
      await logActivity(db, actor, { action: "Created client", type: "client", id: out.shopId, name: cleanText(b.shopName, 80), details: String(b.ownerEmail || "") });
    }
    return res;
  }

  if (b.action === "sandboxSplit") {
    if (!cashfreeConfigured()) return fail("Add the Cashfree keys in Vercel first");
    if (process.env.CASHFREE_ENV === "production") return fail("This is only for Cashfree test mode");
    try { await enableSandboxSplit(); } catch (e) { return fail(`Could not turn on Easy Split: ${e.message}`, 502); }
    await logActivity(db, actor, { action: "Turned on Easy Split (test mode)", type: "settings", id: "", name: "Cashfree", details: "" });
    return NextResponse.json({ ok: true });
  }

  if (!isUuid(b.shopId)) return fail("Invalid shop");
  const { data: shop } = await selectCompat((c) => db.from("shops").select(c).eq("id", b.shopId).maybeSingle(), COLS, NEW_SHOP_COLS);
  if (!shop) return fail("Shop not found", 404);
  if (isDeletedShop(shop)) return fail("This shop's data was deleted. It's kept only for its invoices and agreement, and can't be changed.", 409);
  const log = (action, details = "") => logActivity(db, actor, { action, type: "client", id: shop.id, name: shop.name, details });
  const update = async (patch, ok = {}, logAs = "", logDetails = "") => {
    // Plan details added by later database updates are skipped (not fatal) if that update hasn't been run yet.
    const { error } = await writeCompat((row) => db.from("shops").update(row).eq("id", shop.id), patch, ["billing_cycle", "plan_key", "features", "auto_paused_at", "owner_name", ...GEO_COLS, ...AUTOPAY_COLS]);
    if (error && missingColumn(error)) return fail("Run the latest database update in Supabase (paytoken-update-all-pending.sql) to use this.", 400);
    if (error && /features_check/.test(error.message || "")) return fail("Run the latest database update in Supabase (paytoken-update-021-new-features.sql) to use Table ordering and Order for later.", 400);
    if (error) return fail(error.message.includes("slug") ? "That short link is taken or not allowed" : "Could not save", 400);
    if (logAs) await log(logAs, logDetails);
    return NextResponse.json({ ok: true, ...ok });
  };

  switch (b.action) {
    // Quick switches for the shop's QR: QR orders on/off, UPI on/off ("cash only for now").
    case "qrSwitch": {
      const patch = {};
      if (typeof b.qr === "boolean") patch.accepting_orders = b.qr;
      if (typeof b.upi === "boolean") patch.upi_paused = !b.upi;
      if (!Object.keys(patch).length) return fail("Nothing to change");
      const { error } = await db.from("shops").update(patch).eq("id", shop.id);
      if (error) return fail(/upi_paused/.test(error.message || "") ? "Run database update 056 first." : "Could not save", 400);
      await log(patch.accepting_orders === false ? "Paused QR orders" : patch.accepting_orders === true ? "Turned QR orders on" : patch.upi_paused ? "Switched to cash only" : "Turned UPI back on");
      return NextResponse.json({ ok: true, ...patch });
    }
    // The shop's prepaid wallet: summary, on/off, and "give everyone their money back" (shop leaving).
    case "wallet": {
      if (b.op === "on" || b.op === "off") {
        const { error } = await db.from("shops").update({ wallet_on: b.op === "on" }).eq("id", shop.id);
        if (error) return fail("Run database update 058 first.", 400);
        await log(b.op === "on" ? "Turned wallet on" : "Turned wallet off");
      }
      if (b.op === "refundAll") {
        const r = await refundEveryone(db, shop.id, { user: { id: actor?.id || null, email: `Paytoken team${actor?.email ? ` (${actor.email})` : ""}` } });
        await log("Gave wallet money back to everyone", `UPI ₹${r.upiAmount} to ${r.upiWallets}; cash ₹${r.cashAmount} waiting for ${r.cashWallets}`);
        return NextResponse.json({ ok: true, result: r, summary: await walletSummary(db, shop.id) });
      }
      const summary = await walletSummary(db, shop.id);
      if (!summary) return fail("Run database update 058 first.", 400);
      const { data: s2 } = await db.from("shops").select("wallet_on, accepting_orders, upi_paused").eq("id", shop.id).maybeSingle();
      return NextResponse.json({ ok: true, summary, on: !!s2?.wallet_on, qr: s2?.accepting_orders !== false, upi: s2?.upi_paused !== true });
    }
    case "pause": return update({ suspended: true }, {}, "Paused");
    case "resume": return update({ suspended: false }, {}, "Resumed");

    case "update": {
      const patch = {};
      if (b.planName !== undefined) patch.plan_name = cleanText(b.planName, 60);
      if (b.planAmount !== undefined) { const n = Number(b.planAmount); if (!Number.isInteger(n) || n < 0 || n > 10000000) return fail("Invalid plan amount"); patch.plan_amount = n; }
      if (b.paidUntil !== undefined) { if (b.paidUntil && !isDate(b.paidUntil)) return fail("Invalid date"); patch.paid_until = b.paidUntil || null; }
      if (b.planKey !== undefined || b.features !== undefined) {
        const pf = await planFeatures(b.planKey ?? shop.plan_key ?? "", b.features);
        if (pf.error) return fail(pf.error);
        patch.plan_key = pf.plan_key;
        patch.features = pf.features;
      }
      if (b.billingCycle !== undefined) { if (!["monthly", "yearly"].includes(b.billingCycle)) return fail("Invalid billing cycle"); patch.billing_cycle = b.billingCycle; }
      if (b.ownerPhone !== undefined) { if (b.ownerPhone && !isPhone(b.ownerPhone)) return fail("Invalid phone"); patch.owner_phone = b.ownerPhone || ""; }
      if (b.note !== undefined) patch.admin_note = cleanText(b.note, 500);
      if (b.ownerName !== undefined) patch.owner_name = cleanText(b.ownerName, 80);
      if (b.shopName !== undefined) { const n = cleanText(b.shopName, 80); if (n.length < 2) return fail("Shop name: at least 2 letters"); patch.name = n; }
      if (b.area !== undefined) patch.area = cleanText(b.area, 100);
      if (b.instagram !== undefined) { const h = igHandle(b.instagram); if (String(b.instagram).trim() && !h) return fail("Instagram: type the shop's Instagram name, like @ravi.tea"); patch.instagram = h; }
      if (b.geo !== undefined) { const g = geoPatch(b.geo); if (g.error) return fail(g.error); Object.assign(patch, g.patch); }
      if (b.businessType !== undefined) { if (!TYPE_KEYS.includes(b.businessType)) return fail("Invalid type"); patch.business_type = b.businessType; }
      let emailChanged = false;
      // The owner's login email: changed on their account too (same password, they stay signed in).
      if (b.ownerEmail !== undefined) {
        const email = String(b.ownerEmail || "").trim().toLowerCase();
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email) || email.length > 120) return fail("Owner's email doesn't look right");
        const { data: u } = await db.auth.admin.getUserById(shop.owner_id);
        if (u?.user && (u.user.email || "").toLowerCase() !== email) {
          if (isTeamOwner(shop.owner_id)) return fail("This shop belongs to a Paytoken team login; its email can't be changed here.");
          const { error: ee } = await db.auth.admin.updateUserById(shop.owner_id, { email, email_confirm: true });
          if (ee) return fail(/already|registered|exists/i.test(ee.message || "") ? "That email is already used by another login. Use a different email." : "Couldn't change the owner's email. Try again.");
          await log("Changed owner's email", `${u.user.email} → ${email}`);
          emailChanged = true;
        }
      }
      // A blank short link means "leave it as it is" (shops made before short links have none; printed QRs need an existing one kept).
      if (b.slug !== undefined && String(b.slug).trim() !== "" && b.slug !== shop.slug && shop.slug) {
        return fail("The short link can't be changed: it's inside the QR on printed posters, and they would stop working.");
      }
      if (b.slug !== undefined && String(b.slug).trim() !== "" && b.slug !== shop.slug) {
        const slug = String(b.slug).trim().toLowerCase();
        if (!validSlug(slug)) return fail("Short link: 3–40 small letters, numbers or dashes (like ravi-tea), and not a website page name. Or leave it blank.");
        patch.slug = slug;
      }
      if (b.paymentMode !== undefined) {
        if (!["test", "cashfree"].includes(b.paymentMode)) return fail("Invalid payment mode");
        // Real money must go straight to the shop's own bank (Easy Split), never sit in Paytoken's account.
        // Live money must go straight to the shop: through its OWN Cashfree account (connected by the owner in
        // Settings → Online payments), or Easy Split to its bank. Exception: a shop owned by a Paytoken team login
        // (your own demo shop), whose money is Paytoken's anyway.
        if (b.paymentMode === "cashfree" && shop.payment_mode !== "cashfree" && !isTeamOwner(shop.owner_id) && !(shop.cf_vendor_id && shop.cf_vendor_status === "ACTIVE")) {
          const gw = await getGateway(db, shop.id);
          if (!gw) return fail("The shop owner must first connect their own Cashfree account (their Settings → Online payments). Then switch to live payments.");
          if (gw.status !== "ok") return fail("The shop's own Cashfree account is not working right now. Ask the owner to check Settings → Online payments.");
        }
        patch.payment_mode = b.paymentMode;
      }
      if (b.splitPercent !== undefined) { const p = Number(b.splitPercent); if (!(p > 0 && p <= 100)) return fail("Shop's share must be between 0 and 100%"); patch.split_percent = Math.round(p * 100) / 100; }
      if (!Object.keys(patch).length) return emailChanged ? NextResponse.json({ ok: true }) : fail("Nothing to change");
      const changed = Object.keys(patch).filter((k) => String(patch[k] ?? "") !== String(shop[k] ?? "") && !(k === "plan_key" && !patch.plan_key && !shop.plan_key));
      if (!changed.length) return NextResponse.json({ ok: true });
      const LABEL = { name: "shop name", area: "area", billing_cycle: "billing", plan_name: "plan", plan_amount: "plan price", paid_until: "paid until", owner_phone: "phone", admin_note: "note", business_type: "shop type", slug: "short link", payment_mode: "payments", split_percent: "shop's share" };
      const details = changed.filter((k) => k !== "plan_key").map((k) => (k === "admin_note" ? "note" : k === "features" ? `features: ${featureNames(shop.features)} → ${featureNames(patch.features)}` : `${LABEL[k]}: ${shop[k] ?? "—"} → ${patch[k] ?? "—"}`)).join("; ");
      return update(patch, {}, patch.payment_mode && patch.payment_mode !== shop.payment_mode ? "Changed payments mode" : "Edited", details);
    }

    case "payment": {
      const amount = Number(b.amount);
      if (!Number.isInteger(amount) || amount <= 0 || amount > 10000000) return fail("Enter the amount received");
      const paidOn = b.paidOn && isDate(b.paidOn) ? b.paidOn : indiaToday();
      const kind = ["plan", "setup", "other"].includes(b.kind) ? b.kind : "plan";
      const months = kind === "setup" ? 0 : Number(b.months || 0); // a setup fee never changes the plan date
      if (!Number.isInteger(months) || months < 0 || months > 36) return fail("Invalid months");
      // Extend from the current end date, or from today if the plan already ran out.
      const today = indiaToday();
      const from = shop.paid_until && shop.paid_until > today ? shop.paid_until : today;
      const to = months ? addMonths(from, months) : null;
      const method = cleanText(b.method || "UPI", 30) || "UPI";
      const { data: pay, error } = await writeCompat((row) => db.from("client_payments").insert(row).select("id").single(),
        { shop_id: shop.id, amount, paid_on: paidOn, method, note: cleanText(b.note, 200), period_from: to ? from : null, period_to: to, kind }, ["period_from", "period_to", "kind"]);
      if (error) return fail("Could not save the payment", 500);
      // Your payments sheet + an email to you (if the Google script is set up). Never blocks the payment.
      await notePayment({ date: paidOn, shop: shop.name, area: shop.area || "", amount, method, kind, from: to ? from : "", to: to || "", ref: pay?.id ? `PT-${pay.id}` : "", by: actor.email || "team" });
      const what = `${kind === "setup" ? "Setup fee " : kind === "other" ? "Other " : ""}₹${amount.toLocaleString("en-IN")} by ${method}${to ? `, plan extended to ${niceDate(to)}` : ""}`;
      if (!months) { await log("Recorded payment", what); return NextResponse.json({ ok: true, paymentId: pay?.id }); }
      return update({ paid_until: to, suspended: false, auto_paused_at: null }, { paidUntil: to, paymentId: pay?.id }, "Recorded payment", what);
    }

    case "link": {
      const { data: owner } = await db.auth.admin.getUserById(shop.owner_id);
      if (!owner?.user?.email) return fail("This shop has no owner email");
      try { const { link } = await makeInvite(db, { shopId: shop.id, email: owner.user.email, ownerName: shop.owner_name || "", by: actor.id }); await log("Made login link"); return NextResponse.json({ ok: true, link }); }
      catch (e) { return fail(e.message, 500); }
    }

    // The team connects the shop's own Cashfree (same as the owner's Settings → Online payments).
    case "gateway": {
      const clientId = String(b.clientId || "").trim(), clientSecret = String(b.clientSecret || "").trim();
      const bad = keysProblem(clientId, clientSecret);
      if (bad) return fail(bad.error);
      if (!canLockSecrets()) return fail("Add GATEWAY_SECRET_KEY in Vercel first (it locks the shop's keys).", 503);
      const res = await saveGateway(db, shop.id, { clientId, clientSecret }, actor.id);
      if (!res.ok) return fail(SAVE_FAIL[res.issue] || SAVE_FAIL.cashfree);
      await log("Connected the shop's own Cashfree", maskId(clientId));
      const saved = await getGateway(db, shop.id);
      const check = saved ? await deepCheck(db, saved, shop).catch(() => null) : null;
      return NextResponse.json({ ok: true, check, gateway: { status: saved?.status || "ok", issue: saved?.issue || "", detail: saved?.detail || "", client_id: maskId(clientId) } });
    }
    case "gatewayCheck": {
      const row = await getGateway(db, shop.id);
      if (!row) return fail("No Cashfree account connected yet.");
      const check = await deepCheck(db, row, shop); // full no-charge check: keys, can create a payment, UPI on
      const after = await getGateway(db, shop.id);
      return NextResponse.json({ ok: true, check, gateway: { status: after.status, issue: after.issue, detail: after.detail || "", client_id: maskId(after.client_id) } });
    }

    case "payout": return payout(db, shop, b, update);

    // The team sent the renewal reminder themselves (WhatsApp app). Remember it so the popup shows it as done.
    case "reminded":
      if (!shop.paid_until) return fail("This client has no plan end date");
      return update({ renewal_reminded_for: shop.paid_until, renewal_reminded_at: new Date().toISOString(), renewal_reminded_by: actor.email || "team" }, {}, "Sent renewal reminder", "WhatsApp (by hand)");

    // Sends the renewal reminder through the WhatsApp Business API (needs the Meta setup).
    case "sendReminder": {
      if (!shop.paid_until) return fail("This client has no plan end date");
      if (!shop.owner_phone) return fail("Add the owner's WhatsApp number first");
      const out = await sendRenewal(shop);
      if (!out.sent) return fail(out.error === "not configured" ? "WhatsApp API isn't set up yet. Use \"WhatsApp\" to send it from your phone." : `WhatsApp didn't send it: ${out.error}`, 502);
      return update({ renewal_reminded_for: shop.paid_until, renewal_reminded_at: new Date().toISOString(), renewal_reminded_by: actor.email || "team" }, {}, "Sent renewal reminder", "WhatsApp API");
    }

    case "payoutStatus": {
      if (!shop.cf_vendor_id) return fail("No bank account added yet");
      try { const status = await getVendorStatus(shop.cf_vendor_id); return update({ cf_vendor_status: status }, { status }); }
      catch (e) { return fail(e.message, 502); }
    }

    // ---- AutoPay for the Paytoken plan fee (Cashfree Subscriptions) ----
    case "autopayStart": {
      if (!cashfreeConfigured()) return fail("Cashfree isn't connected yet. Add CASHFREE_CLIENT_ID and CASHFREE_CLIENT_SECRET in Vercel first.");
      if (!("autopay_status" in shop)) return fail("Run the latest database update in Supabase (paytoken-update-autopay.sql) to use AutoPay.");
      if (!(shop.plan_amount > 0)) return fail("Set the plan price first (Edit → plan), then set up AutoPay.");
      if (!shop.owner_phone) return fail("Add the owner's WhatsApp number first (Edit → phone).");
      if (shop.autopay_status === "ACTIVE") return fail("AutoPay is already on for this shop. Cancel it first to change the amount.");
      const { data: owner } = await db.auth.admin.getUserById(shop.owner_id);
      const email = owner?.user?.email;
      if (!email) return fail("This shop has no owner email");
      // First automatic charge: the day the current plan runs out (at least 2 days from now, for the bank's pre-debit notice).
      const soonest = addDays(indiaToday(), 2);
      const firstDay = shop.paid_until && shop.paid_until > soonest ? shop.paid_until : soonest;
      const subscriptionId = subscriptionIdFor(shop.id);
      const key = randomBytes(18).toString("hex");
      const link = `${site()}/autopay/${shop.id}?k=${key}`;
      let sub;
      try {
        sub = await createSubscription({
          subscriptionId, amount: shop.plan_amount, cycle: shop.billing_cycle || "monthly", firstCharge: `${firstDay}T10:00:00+05:30`,
          planName: `Paytoken ${shop.plan_name || "plan"}`, customer: { name: shop.name, email, phone: shop.owner_phone }, returnUrl: `${link}&done=1`,
        });
      } catch (e) { return fail(e.message, 502); }
      return update({ autopay_subscription_id: subscriptionId, autopay_session_id: sub.sessionId, autopay_key: key, autopay_status: "LINK_SENT", autopay_amount: shop.plan_amount, autopay_next_date: firstDay, autopay_note: "", autopay_updated_at: new Date().toISOString() },
        { link, firstCharge: firstDay }, "Made AutoPay link", `₹${shop.plan_amount.toLocaleString("en-IN")} ${shop.billing_cycle === "yearly" ? "per year" : "per month"}, first charge ${niceDate(firstDay)}`);
    }

    case "autopayRefresh": {
      if (!shop.autopay_subscription_id) return fail("AutoPay isn't set up for this shop");
      try {
        const s = await getSubscription(shop.autopay_subscription_id);
        return update({ autopay_status: s.status || shop.autopay_status, autopay_next_date: s.next ? String(s.next).slice(0, 10) : shop.autopay_next_date, autopay_updated_at: new Date().toISOString() }, { status: s.status, label: autopayLabel(s.status) });
      } catch (e) { return fail(e.message, 502); }
    }

    case "autopayCancel": {
      if (!shop.autopay_subscription_id) return fail("AutoPay isn't set up for this shop");
      try { await cancelSubscription(shop.autopay_subscription_id); }
      catch (e) { if (!["LINK_SENT", "LINK_EXPIRED", "EXPIRED", "INITIALIZED"].includes(shop.autopay_status)) return fail(e.message, 502); }
      return update({ autopay_status: "CANCELLED", autopay_session_id: "", autopay_key: "", autopay_next_date: null, autopay_updated_at: new Date().toISOString() }, {}, "Cancelled AutoPay");
    }

    default: return fail("Unknown action");
  }
}

async function createClient(db, b) {
  const email = String(b.ownerEmail || "").trim().toLowerCase();
  const name = cleanText(b.shopName, 80);
  const type = TYPE_KEYS.includes(b.businessType) ? b.businessType : "tea";
  if (!isEmail(email)) return fail("Enter the owner's email");
  if (name.length < 2) return fail("Enter the shop name");
  if (b.ownerPhone && !isPhone(b.ownerPhone)) return fail("Enter a valid 10-digit phone, or leave it empty");
  const planAmount = Number(b.planAmount || 0);
  if (!Number.isInteger(planAmount) || planAmount < 0) return fail("Invalid plan amount");
  if (b.paidUntil && !isDate(b.paidUntil)) return fail("Invalid date");

  let owner;
  try { owner = await ownerAccount(db, email); } catch (e) { return fail(e.message, 500); }
  const slug = await uniqueSlug(db, b.slug && validSlug(b.slug) ? b.slug : slugify(name));

  const pf = await planFeatures(typeof b.planKey === "string" ? b.planKey : "", b.features);
  if (pf.error) return fail(pf.error);
  const geo = b.geo ? geoPatch(b.geo) : { patch: {} };
  if (geo.error) return fail(geo.error);
  const { data: shop, error } = await writeCompat((row) => db.from("shops").insert(row).select("id, slug").single(), {
    ...geo.patch,
    ...(igHandle(b.instagram) ? { instagram: igHandle(b.instagram) } : {}),
    plan_key: pf.plan_key, features: pf.features,
    owner_id: owner.id, name, area: cleanText(b.area, 100), business_type: type, slug,
    plan_name: cleanText(b.planName, 60), plan_amount: planAmount, paid_until: b.paidUntil || null,
    owner_phone: b.ownerPhone || "", admin_note: cleanText(b.note, 500), owner_name: cleanText(b.ownerName, 80),
    ...(b.billingCycle === "yearly" ? { billing_cycle: "yearly" } : {}),
  }, ["billing_cycle", "plan_key", "features", "owner_name", ...GEO_COLS]);
  if (error && /features_check/.test(error.message || "")) return fail("Run the latest database update in Supabase (paytoken-update-021-new-features.sql) to use Table ordering and Order for later, or untick them for now.", 400);
  if (error) return fail("Could not create the shop", 500);

  if (b.starterMenu !== false && BUSINESS_TYPES[type].menu.length) {
    await db.from("menu_items").insert(BUSINESS_TYPES[type].menu.map(([n, c, p, counterOnly], i) => ({
      shop_id: shop.id, name: n, category: c, price: p, counter_only: !!counterOnly, sort_order: i,
    })));
  }
  let link = "";
  try { ({ link } = await makeInvite(db, { shopId: shop.id, email, ownerName: cleanText(b.ownerName, 80) })); } catch { /* the team can make a new link from the Clients page */ }
  return NextResponse.json({ ok: true, shopId: shop.id, slug: shop.slug, link });
}

// Adds the shop's bank account (or UPI ID) to Cashfree Easy Split. Full numbers go only to Cashfree;
// Paytoken keeps the last 4 digits so the team can tell accounts apart.
async function payout(db, shop, b, update) {
  if (!cashfreeConfigured()) return fail("Add the Cashfree keys in Vercel first");
  const holder = cleanText(b.holder, 100);
  const pan = String(b.pan || "").toUpperCase().trim();
  const email = String(b.email || "").trim();
  const phone = String(b.phone || shop.owner_phone || "");
  if (holder.length < 3) return fail("Enter the account holder's name exactly as in the bank");
  if (!/^[A-Z]{5}[0-9]{4}[A-Z]$/.test(pan)) return fail("Enter a valid PAN, e.g. ABCDE1234F");
  if (!isEmail(email)) return fail("Enter the owner's email");
  if (!isPhone(phone)) return fail("Enter the owner's 10-digit phone");

  let payoutInfo, last4;
  if (b.kind === "upi") {
    const vpa = String(b.vpa || "").trim();
    if (!/^[a-zA-Z0-9.\-_]{2,80}@[a-zA-Z]{2,30}$/.test(vpa)) return fail("Enter a valid UPI ID, e.g. ravi@okaxis");
    payoutInfo = { kind: "upi", vpa, holder };
    last4 = vpa.split("@")[1].slice(0, 12);
  } else {
    const accountNumber = String(b.accountNumber || "").replace(/\s/g, "");
    const ifsc = String(b.ifsc || "").toUpperCase().trim();
    if (!/^\d{9,18}$/.test(accountNumber)) return fail("Enter a valid bank account number");
    if (!/^[A-Z]{4}0[A-Z0-9]{6}$/.test(ifsc)) return fail("Enter a valid IFSC, e.g. SBIN0001234");
    payoutInfo = { kind: "bank", accountNumber, ifsc, holder };
    last4 = accountNumber.slice(-4);
  }
  const vendorId = shop.cf_vendor_id || vendorIdFor(shop.id);
  try {
    const { status } = await createVendor({ vendorId, name: holder, email, phone, pan, payout: payoutInfo });
    return update({ cf_vendor_id: vendorId, cf_vendor_status: status, payout_last4: last4 }, { status }, "Added payout account", `••${last4} (${status})`);
  } catch (e) {
    return fail(e.message, 502);
  }
}

