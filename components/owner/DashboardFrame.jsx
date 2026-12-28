"use client";
import { useOwner } from "@/components/owner/useOwner";
import OwnerHeader from "@/components/owner/OwnerHeader";
import { supabaseConfigured } from "@/lib/supabaseBrowser";
import { usePathname } from "next/navigation";
import PaytokenLoader from "@/components/brand/PaytokenLoader";

function NotSetUp() {
  return (
    <main className="wrap" style={{ padding: 40, maxWidth: 560 }}>
      <h1 style={{ fontSize: 26 }}>Almost there</h1>
      <p>This site isn&apos;t connected to its database yet. In Vercel → Settings → Environment Variables, add
        <code> NEXT_PUBLIC_SUPABASE_URL</code> and <code>NEXT_PUBLIC_SUPABASE_ANON_KEY</code>, then Redeploy.</p>
    </main>
  );
}

export default function DashboardFrame({ children }) {
  if (!supabaseConfigured) return <NotSetUp />;
  return <Signed>{children}</Signed>;
}

function Signed({ children }) {
  const user = useOwner();
  const path = usePathname();
  if (!user) return <div className="ad-root own"><PaytokenLoader /></div>;
  if (path !== "/dashboard") return children; // shop pages have their own sidebar frame
  return (
    <>
      <OwnerHeader email={user.email} />
      <main className="wrap" style={{ padding: "24px 16px 60px" }}>{children}</main>
    </>
  );
}
