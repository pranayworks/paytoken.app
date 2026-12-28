import { NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { isUuid } from "@/lib/format";
import { shopUser } from "@/lib/accounts";
import { getGateway, saveGateway, recheck, deepCheck, maskId, isTeamOwner, keysProblem } from "@/lib/shopGateway";
import { isPlatformAdmin } from "@/lib/admin";
import { canLockSecrets } from "@/lib/secretBox";
import { logActivity } from "@/lib/activity";

export const dynamic = "force-dynamic";
const fail = (error, status = 400, code = "") => NextResponse.json({ error, ...(code ? { code } : {}) }, { status });
const RECHECK_MS = 60 * 60 * 1000; // opening the page re-checks a connected account at most once an hour

// The shop's own Cashfree account (customers' money goes straight to the shop's bank).
// Owner only for connecting and removing; the manager can see whether it works.
async function check(req, shopId, roles) {
  if (!isUuid(shopId)) return { err: fail("Invalid request") };
  const db = supabaseAdmin();
  const me = await shopUser(req, db, shopId, "id, name, owner_id, owner_phone, payment_mode, cf_vendor_id, cf_vendor_status");
  if (me && roles.includes(me.role)) return { db, me, shop: me.shop };
  // The Paytoken team can check (not change) any shop's payments from Admin.
  if (roles.includes("team") && await isPlatformAdmin(req).catch(() => false)) {
    const { data: shop } = await db.from("shops").select("id, name, owner_id, owner_phone, payment_mode, cf_vendor_id, cf_vendor_status").eq("id", shopId).maybeSingle();
    if (shop) return { db, me: { role: "team", user: null }, shop };
  }
  return { err: fail("Only the shop owner can do this", 403) };
}

function view(row, shop) {
  return {
    connected: !!row,
    clientId: row ? maskId(row.client_id) : "",
    secretLast4: row?.secret_last4 || "",
    status: row?.status || "",
    issue: row?.issue || "",
    detail: row?.detail || "", // Cashfree's own words, if it refused
    checkedAt: row?.checked_at || null,
    downSince: row?.down_since || null,
    paymentMode: shop.payment_mode,
    live: shop.payment_mode === "cashfree",
  };
}

export async function GET(req, { params }) {
  const { shopId } = await params;
  const c = await check(req, shopId, ["owner", "manager"]);
  if (c.err) return c.err;
  const row = await getGateway(c.db, shopId);
  if (row && Date.now() - new Date(row.checked_at || 0).getTime() > RECHECK_MS) await recheck(c.db, row, c.shop.name);
  return NextResponse.json(view(row, c.shop));
}

export async function POST(req, { params }) {
  const { shopId } = await params;
  const b = await req.json().catch(() => null);
  if (!b) return fail("Invalid request");
  const c = await check(req, shopId, b.action === "test" ? ["owner", "manager", "team"] : ["owner"]);
  if (c.err) return c.err;

  if (b.action === "test") {
    const row = await getGateway(c.db, shopId);
    if (!row) return fail("Connect your Cashfree account first");
    const result = await deepCheck(c.db, row, c.shop);
    return NextResponse.json({ ...view(row, c.shop), check: result });
  }

  if (b.action === "save") {
    const clientId = String(b.clientId || "").trim();
    const clientSecret = String(b.clientSecret || "").trim();
    const bad = keysProblem(clientId, clientSecret);
    if (bad) return fail(bad.error, 400, bad.code);
    if (!canLockSecrets()) return fail("Saving payment keys is not set up yet. Please contact Paytoken.", 503);
    const res = await saveGateway(c.db, shopId, { clientId, clientSecret }, c.me.user.id);
    if (!res.ok) {
      if (res.issue === "db") return fail("Please ask Paytoken to run the latest database update (030).", 503);
      const msg = res.issue === "keys" ? "Cashfree did not accept these keys. Please copy the LIVE App ID and Secret Key again." :
        res.issue === "account" ? "Cashfree accepted the keys, but this account can't take payments yet (KYC or activation pending). Finish it in Cashfree, then try again." :
        res.issue === "whitelist" ? "Cashfree is blocking the Paytoken website. In Cashfree → Developers → Whitelisting, add paytoken-app.vercel.app, then try again." :
        "Could not reach Cashfree right now. Please try again in a few minutes.";
      return fail(msg, 400, res.issue);
    }
    await logActivity(c.db, null, { action: "Shop connected its own Cashfree", type: "client", id: shopId, name: c.shop.name, details: maskId(clientId) });
    // Straight away: can this account really take a UPI payment? (No one is charged.)
    const saved = await getGateway(c.db, shopId);
    const result = saved ? await deepCheck(c.db, saved, c.shop).catch(() => null) : null;
    return NextResponse.json({ ...view(saved, c.shop), check: result });
  }
  return fail("Invalid request");
}

// Removes the keys. A live shop goes back to test mode, so its customers' money can't end up anywhere else.
export async function DELETE(req, { params }) {
  const { shopId } = await params;
  const c = await check(req, shopId, ["owner"]);
  if (c.err) return c.err;
  await c.db.from("shop_gateways").delete().eq("shop_id", shopId);
  const split = c.shop.cf_vendor_id && c.shop.cf_vendor_status === "ACTIVE";
  if (c.shop.payment_mode === "cashfree" && !split && !isTeamOwner(c.shop.owner_id)) {
    await c.db.from("shops").update({ payment_mode: "test" }).eq("id", shopId);
    c.shop.payment_mode = "test";
  }
  await logActivity(c.db, null, { action: "Shop removed its own Cashfree", type: "client", id: shopId, name: c.shop.name, details: "" });
  return NextResponse.json(view(null, c.shop));
}
