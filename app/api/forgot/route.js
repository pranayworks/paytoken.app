import { NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { makeInvite } from "@/lib/invite";
import { resetEmail } from "@/lib/welcomeEmail";
import { scriptConfigured, scriptEmail } from "@/lib/googleScript";
import { logActivity } from "@/lib/activity";
import { isDeletedShop } from "@/lib/deletedShop";

export const dynamic = "force-dynamic";
const site = () => (process.env.NEXT_PUBLIC_SITE_URL || "https://paytoken-app.vercel.app").replace(/\/+$/, "");
// Same answer whether or not the email has an account, so nobody can use this to find out who uses Paytoken.
const SAME = () => NextResponse.json({ ok: true });

async function findUser(db, email) {
  for (let page = 1; page <= 10; page++) {
    const { data, error } = await db.auth.admin.listUsers({ page, perPage: 1000 });
    if (error || !data?.users?.length) return null;
    const u = data.users.find((x) => String(x.email || "").toLowerCase() === email);
    if (u) return u;
    if (data.users.length < 1000) return null;
  }
  return null;
}

// POST { email }: "Forgot password?" on the login page. Emails a one-time link to choose a new password.
export async function POST(req) {
  const b = await req.json().catch(() => ({}));
  const email = String(b?.email || "").trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 200) return NextResponse.json({ error: "Please type the email you sign in with." }, { status: 400 });
  const db = supabaseAdmin();
  const user = await findUser(db, email).catch(() => null);
  if (!user) return SAME();

  const { data: shops } = await db.from("shops").select("id, name, owner_name, suspended, admin_note").eq("owner_id", user.id).order("created_at");
  const shop = (shops || []).find((s) => !isDeletedShop(s));
  if (shop) {
    // At most one email every 2 minutes, and 6 a day, for each owner.
    const { data: recent } = await db.from("shop_invites").select("created_at").eq("shop_id", shop.id).eq("created_by", user.id)
      .gt("created_at", new Date(Date.now() - 24 * 3600 * 1000).toISOString());
    if ((recent || []).length >= 6 || (recent || []).some((r) => Date.now() - new Date(r.created_at).getTime() < 120000)) return SAME();
    const { link, short } = await makeInvite(db, { shopId: shop.id, email, ownerName: shop.owner_name || "", by: user.id, hours: 1 }).catch(() => ({}));
    let sent = false;
    if (short && scriptConfigured()) {
      const { subject, html } = resetEmail({ name: shop.owner_name, shopName: shop.name, email, link });
      sent = (await scriptEmail(email, subject, html)).ok === true;
    }
    if (!sent) sent = !(await db.auth.resetPasswordForEmail(email, { redirectTo: `${site()}/welcome` })).error;
    await logActivity(db, null, { action: sent ? "Owner asked for a password reset (email sent)" : "Owner asked for a password reset (email FAILED)", type: "client", id: shop.id, name: shop.name, details: email }).catch(() => {});
    return SAME();
  }
  // Staff (no shop of their own): Supabase's own reset email.
  await db.auth.resetPasswordForEmail(email, { redirectTo: `${site()}/welcome` }).catch(() => {});
  return SAME();
}
