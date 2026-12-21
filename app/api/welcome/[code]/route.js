import { NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { readInvite } from "@/lib/invite";
import { logActivity } from "@/lib/activity";
import { welcomeEmail } from "@/lib/welcomeEmail";
import { scriptConfigured, scriptEmail } from "@/lib/googleScript";
import { sendTeamEmail, teamEmail } from "@/lib/teamEmail";

export const dynamic = "force-dynamic";
const fail = (error, status = 400, code = "") => NextResponse.json({ error, ...(code ? { code } : {}) }, { status });
const site = () => (process.env.NEXT_PUBLIC_SITE_URL || "https://paytoken-app.vercel.app").replace(/\/+$/, "");

// GET: who the welcome link is for (name, shop, email), so the page can greet them.
export async function GET(req, { params }) {
  const { code } = await params;
  const db = supabaseAdmin();
  const { state, inv } = await readInvite(db, code);
  if (state !== "ok") return NextResponse.json({ state });
  const { data: shop } = await db.from("shops").select("id, name, owner_id").eq("id", inv.shop_id).maybeSingle();
  if (!shop) return NextResponse.json({ state: "missing" });
  // An owner who has signed in before is resetting their password, not joining.
  const { data: u } = shop.owner_id ? await db.auth.admin.getUserById(shop.owner_id) : { data: null };
  return NextResponse.json({ state, email: inv.email, ownerName: inv.owner_name, shopName: shop.name, returning: !!u?.user?.last_sign_in_at });
}

// POST { password }: sets the owner's password (on the server), uses up the link, sends the welcome email.
export async function POST(req, { params }) {
  const { code } = await params;
  const b = await req.json().catch(() => ({}));
  const pw = typeof b?.password === "string" ? b.password : "";
  if (pw.length < 8) return fail("Use at least 8 characters.", 400, "short");
  if (pw.length > 72) return fail("Use at most 72 characters.", 400, "long");
  const db = supabaseAdmin();
  const { state, inv } = await readInvite(db, code);
  if (state !== "ok") return fail(state === "used" ? "This link was already used. Please sign in." : "This link has expired. Ask Paytoken for a new one.", 410, state);
  const { data: shop } = await db.from("shops").select("id, name, owner_id, slug").eq("id", inv.shop_id).maybeSingle();
  if (!shop?.owner_id) return fail("This shop no longer exists.", 404, "missing");
  const { data: u } = await db.auth.admin.getUserById(shop.owner_id);
  if (!u?.user || String(u.user.email).toLowerCase() !== inv.email) return fail("This link doesn't match the shop's owner any more. Ask Paytoken for a new one.", 409, "mismatch");

  // Use the link up first, so it can't set the password twice at the same moment.
  const { data: claimed } = await db.from("shop_invites").update({ used_at: new Date().toISOString() }).eq("code", inv.code).is("used_at", null).select("code");
  if (!claimed?.length) return fail("This link was already used. Please sign in.", 410, "used");
  const { error } = await db.auth.admin.updateUserById(shop.owner_id, { password: pw, email_confirm: true });
  if (error) {
    await db.from("shop_invites").update({ used_at: null }).eq("code", inv.code); // let them try again
    return fail(/weak|short|pwned/i.test(error.message || "") ? "This password is too easy to guess. Please choose another." : "Could not save the password. Please try again.", 400, "weak");
  }

  if (u.user.last_sign_in_at) {
    await logActivity(db, null, { action: "Owner set a new password", type: "client", id: shop.id, name: shop.name, details: inv.email });
    return NextResponse.json({ ok: true, email: inv.email, shopId: shop.id, emailed: false, returning: true });
  }
  await logActivity(db, null, { action: "Owner set their password", type: "client", id: shop.id, name: shop.name, details: inv.email });
  // Welcome email to the owner (from your Gmail, through the Google Sheet's script) and a note to you.
  const { subject, html } = welcomeEmail({ name: inv.owner_name, shopName: shop.name, email: inv.email, site: site(), menuUrl: `${site()}/${shop.slug || `s/${shop.id}`}`, shopId: shop.id });
  let emailed = false;
  if (scriptConfigured()) emailed = (await scriptEmail(inv.email, subject, html)).ok === true;
  await sendTeamEmail({ subject: `🎉 ${shop.name} is now signed in to Paytoken`, key: `joined-${inv.code}`, html: teamEmail({ title: `${shop.name} set their password`, tone: "ok", shopId: shop.id, lines: [`${inv.owner_name || "The owner"} (${inv.email}) has set their password and can now use Paytoken.`, emailed ? "Their welcome email was sent." : "No welcome email was sent (Google script not set up)."] }) });
  return NextResponse.json({ ok: true, email: inv.email, shopId: shop.id, emailed });
}
