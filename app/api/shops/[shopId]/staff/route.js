import { NextResponse } from "next/server";
import { limit } from "@/lib/rateLimit";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { isUuid } from "@/lib/format";
import { cleanText } from "@/lib/secure";
import { hasFeature } from "@/lib/features";
import { accountFor, setPasswordLink, shopUser } from "@/lib/accounts";
import { logActivity } from "@/lib/activity";

export const dynamic = "force-dynamic";
const ROLES = ["manager", "cashier", "waiter", "kitchen"];
const fail = (error, status = 400) => NextResponse.json({ error }, { status });
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

async function owner(req, shopId) {
  if (!isUuid(shopId)) return null;
  const db = supabaseAdmin();
  const me = await shopUser(req, db, shopId);
  return me && me.role === "owner" ? { ...me, db } : null;
}

// The shop's staff list (owner only).
export async function GET(req, { params }) {
  const { shopId } = await params;
  const me = await owner(req, shopId);
  if (!me) return fail("Only the shop owner can manage staff", 403);
  const { data, error } = await me.db.from("shop_members").select("id, email, name, role, created_at").eq("shop_id", shopId).order("created_at");
  if (error) return NextResponse.json({ staff: [], setup: "missing" });
  return NextResponse.json({ staff: data || [] });
}

// Add a staff member, change their role, make a new login link, or remove them.
export async function POST(req, { params }) {
  const limited = await limit(supabaseAdmin(), req, "staff", { max: 30, windowSec: 3600 });
  if (limited) return limited;
  const { shopId } = await params;
  const me = await owner(req, shopId);
  if (!me) return fail("Only the shop owner can manage staff", 403);
  if (!hasFeature(me.shop, "staff")) return fail("Staff logins aren't in this shop's plan. Ask Paytoken to add them.", 403);
  const b = await req.json().catch(() => null);
  const db = me.db;

  if (b?.action === "add") {
    const email = String(b.email || "").trim().toLowerCase();
    const name = cleanText(b.name, 60);
    if (!EMAIL.test(email) || email.length > 200) return fail("Enter a valid email address");
    if (!ROLES.includes(b.role)) return fail("Pick a role");
    if (email === String(me.user.email || "").toLowerCase()) return fail("That's your own login");
    const { count } = await db.from("shop_members").select("id", { count: "exact", head: true }).eq("shop_id", shopId);
    if ((count || 0) >= 25) return fail("A shop can have up to 25 staff logins");
    let user;
    try { user = await accountFor(db, email); } catch { return fail("Could not create the login. Please try again.", 500); }
    const { data: isOwner } = await db.from("shops").select("id").eq("owner_id", user.id).limit(1);
    if (isOwner?.length) return fail("This email already owns a Paytoken shop. Use a different email for staff.");
    const { data: already } = await db.from("shop_members").select("id").eq("shop_id", shopId).eq("user_id", user.id).maybeSingle();
    if (already) return fail("This person is already on your staff");
    const { error } = await db.from("shop_members").insert({ shop_id: shopId, user_id: user.id, email, name, role: b.role });
    if (error) return fail(/duplicate|unique/i.test(error.message) ? "This person is already on your staff" : "Could not add staff. Please try again.", 400);
    let link = "";
    try { link = await setPasswordLink(db, email); } catch { /* the owner can make a new link from the list */ }
    await logActivity(db, { id: me.user.id, email: me.user.email }, { action: "Added staff", type: "client", id: shopId, name: me.shop.name, details: `${name || email} · ${b.role}` });
    return NextResponse.json({ ok: true, link });
  }

  if (!isUuid(b?.id)) return fail("Invalid request");
  const { data: m } = await db.from("shop_members").select("id, email, name, role").eq("id", b.id).eq("shop_id", shopId).maybeSingle();
  if (!m) return fail("Not found", 404);

  if (b.action === "role") {
    if (!ROLES.includes(b.role)) return fail("Pick a role");
    await db.from("shop_members").update({ role: b.role }).eq("id", m.id);
    return NextResponse.json({ ok: true });
  }
  if (b.action === "link") {
    try { return NextResponse.json({ ok: true, link: await setPasswordLink(db, m.email) }); } catch { return fail("Could not make the link", 500); }
  }
  if (b.action === "remove") {
    await db.from("shop_members").delete().eq("id", m.id);
    await logActivity(db, { id: me.user.id, email: me.user.email }, { action: "Removed staff", type: "client", id: shopId, name: me.shop.name, details: `${m.name || m.email} · ${m.role}` });
    return NextResponse.json({ ok: true });
  }
  return fail("Unknown action");
}
