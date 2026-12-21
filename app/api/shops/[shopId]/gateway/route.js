import { NextResponse } from "next/server";
import { limit } from "@/lib/rateLimit";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { isUuid } from "@/lib/format";
import { shopUser } from "@/lib/accounts";
import { getGateway, saveGateway, recheck, maskId, isTeamOwner } from "@/lib/shopGateway";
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
  const me = await shopUser(req, db, shopId, "id, name, owner_id, payment_mode, cf_vendor_id, cf_vendor_status");
  if (!me || !roles.includes(me.role)) return { err: fail("Only the shop owner can do this", 403) };
  return { db, me, shop: me.shop };
}

function view(row, shop) {
  return {
    connected: !!row,
    clientId: row ? maskId(row.client_id) : "",
    secretLast4: row?.secret_last4 || "",
    status: row?.status || "",
    issue: row?.issue || "",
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
  const limited = await limit(supabaseAdmin(), req, "gateway", { max: 10, windowSec: 600 });
  if (limited) return limited;
  const { shopId } = await params;
  const c = await check(req, shopId, ["owner"]);
  if (c.err) return c.err;
  const b = await req.json().catch(() => null);
  if (!b) return fail("Invalid request");

  if (b.action === "test") {
    const row = await getGateway(c.db, shopId);
    if (!row) return fail("Connect your Cashfree account first");
    await recheck(c.db, row, c.shop.name);
    return NextResponse.json(view(row, c.shop));
  }

  if (b.action === "save") {
    const clientId = String(b.clientId || "").trim();
    const clientSecret = String(b.clientSecret || "").trim();
    if (!/^[A-Za-z0-9_\-.]{6,120}$/.test(clientId)) return fail("Please paste the App ID (Client ID) from Cashfree.", 400, "badId");
    if (!/^[A-Za-z0-9_\-.]{10,200}$/.test(clientSecret)) return fail("Please paste the Secret Key from Cashfree.", 400, "badSecret");
    if (process.env.CASHFREE_ENV === "production" && /^TEST/i.test(clientId)) return fail("These are Cashfree TEST keys. Please copy the LIVE (Production) keys.", 400, "testKeys");
    if (!canLockSecrets()) return fail("Saving payment keys is not set up yet. Please contact Paytoken.", 503);
    const res = await saveGateway(c.db, shopId, { clientId, clientSecret }, c.me.user.id);
    if (!res.ok) {
      if (res.issue === "db") return fail("Please ask Paytoken to run the latest database update (030).", 503);
      const msg = res.issue === "keys" ? "Cashfree did not accept these keys. Please copy the LIVE App ID and Secret Key again." :
        res.issue === "account" ? "Cashfree accepted the keys, but this account can't take payments yet (KYC or activation pending). Finish it in Cashfree, then try again." :
        "Could not reach Cashfree right now. Please try again in a few minutes.";
      return fail(msg, 400, res.issue);
    }
    await logActivity(c.db, null, { action: "Shop connected its own Cashfree", type: "client", id: shopId, name: c.shop.name, details: maskId(clientId) });
    return NextResponse.json(view(await getGateway(c.db, shopId), c.shop));
  }
  return fail("Invalid request");
}

// Removes the keys. A live shop goes back to test mode, so its customers' money can't end up anywhere else.
export async function DELETE(req, { params }) {
  const limited = await limit(supabaseAdmin(), req, "gateway", { max: 10, windowSec: 600 });
  if (limited) return limited;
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
