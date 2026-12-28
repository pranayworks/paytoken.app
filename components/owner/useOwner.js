"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { supabaseBrowser } from "@/lib/supabaseBrowser";

const DEMO_ID = "de300000-0000-4000-8000-000000000001";

// Returns the signed-in shop owner, or sends them to /login.
export function useOwner() {
  const router = useRouter();
  const [user, setUser] = useState(null);
  useEffect(() => {
    const sb = supabaseBrowser();
    // If the login has really ended, sign in again and come straight back to this page.
    // The demo shop's link opens the demo by itself, never a sign-in form.
    const toLogin = () => router.replace(window.location.pathname.includes(DEMO_ID) ? "/demo?go=1" : `/login?next=${encodeURIComponent(window.location.pathname + window.location.search)}`);
    sb.auth.getSession().then(async ({ data: s }) => {
      if (!s.session) return toLogin();
      const { data, error } = await sb.auth.getUser();
      if (data.user) return setUser(data.user);
      // No internet right now: keep the saved login and carry on instead of signing out.
      if (error && !/jwt|token|session|invalid|expired|not found|401|403/i.test(`${error.message} ${error.status}`)) return setUser(s.session.user);
      toLogin();
    });
    const { data: sub } = sb.auth.onAuthStateChange((event, session) => {
      if (event === "SIGNED_OUT" && !session) toLogin();
    });
    return () => sub.subscription.unsubscribe();
  }, [router]);
  return user;
}

// Loads one shop the owner can see (row level security hides others).
export function useShop(shopId, user) {
  const [shop, setShop] = useState(undefined);
  const [version, setVersion] = useState(0);
  useEffect(() => {
    if (!user) return;
    const sb = supabaseBrowser();
    sb.from("shops").select("*").eq("id", shopId).maybeSingle().then(async ({ data, error }) => {
      // An expired or ended login: send them to sign in again and come back here.
      if (error && /jwt|token|auth|401/i.test(`${error.message} ${error.code}`)) {
        await sb.auth.signOut({ scope: "local" }).catch(() => {});
        window.location.replace(shopId === DEMO_ID ? "/demo?go=1" : `/login?next=${encodeURIComponent(window.location.pathname)}`);
        return;
      }
      if (!data) return setShop(null);
      // Owner, or a staff member with a role (manager, cashier, waiter, kitchen).
      let role = "owner";
      if (data.owner_id !== user.id) {
        const { data: m } = await sb.from("shop_members").select("role").eq("shop_id", shopId).eq("user_id", user.id).maybeSingle();
        role = m?.role === "partner" ? "owner" : m?.role || "none"; // co-owner: same screens as the owner
      }
      setShop({ ...data, role });
    });
  }, [shopId, user, version]);
  return [shop, () => setVersion((v) => v + 1)];
}
