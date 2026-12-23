import "server-only";

const site = () => (process.env.NEXT_PUBLIC_SITE_URL || "").replace(/\/+$/, "");

// Finds a login by email, or creates it (no password yet: they set one from the link).
export async function accountFor(db, email) {
  const created = await db.auth.admin.createUser({ email, email_confirm: true });
  if (created.data?.user) return created.data.user;
  const link = await db.auth.admin.generateLink({ type: "magiclink", email });
  if (link.data?.user) return link.data.user;
  throw new Error(created.error?.message || "Could not create the account");
}

// One-time link to set a password and land in the dashboard.
export async function setPasswordLink(db, email) {
  const { data, error } = await db.auth.admin.generateLink({ type: "recovery", email, options: { redirectTo: `${site()}/welcome` } });
  if (error || !data?.properties?.action_link) throw new Error(error?.message || "Could not make the login link");
  return data.properties.action_link;
}

// Who is calling: the shop's owner, or one of its staff. Returns { db, user, shop, role } or null.
export async function shopUser(req, db, shopId, cols = "id, name, owner_id, features") {
  const token = (req.headers.get("authorization") || "").replace(/^Bearer\s+/i, "");
  if (!token || token.length > 4096) return null;
  const { data, error } = await db.auth.getUser(token);
  if (error || !data?.user?.id) return null;
  const { data: shop } = await db.from("shops").select(cols).eq("id", shopId).maybeSingle();
  if (!shop) return null;
  if (shop.owner_id === data.user.id) return { user: data.user, shop, role: "owner" };
  const { data: m } = await db.from("shop_members").select("role").eq("shop_id", shopId).eq("user_id", data.user.id).maybeSingle();
  // A co-owner ("partner") has the owner's powers here.
  return m ? { user: data.user, shop, role: m.role === "partner" ? "owner" : m.role, partner: m.role === "partner" } : null;
}
