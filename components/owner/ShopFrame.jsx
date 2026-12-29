"use client";
import { useOwner, useShop } from "@/components/owner/useOwner";
import PlanNotice from "@/components/owner/PlanNotice";
import OpenStatus from "@/components/owner/OpenStatus";
import AgreementGate from "@/components/owner/AgreementGate";
import KycGate from "@/components/owner/KycGate";
import OwnerShell from "@/components/owner/OwnerShell";
import { canSee, OWNER_TEXT } from "@/lib/ownerText";
import PaytokenLoader from "@/components/brand/PaytokenLoader";
import { supabaseBrowser } from "@/lib/supabaseBrowser";
import { DemoBar, DemoLocked, DEMO_LOCKED_PAGES } from "@/components/owner/DemoBits";

// The signed-in login isn't the owner or staff of this shop: say who is signed in and offer the way out.
function NoAccess({ user, shopId }) {
  // Someone opened the demo shop's link while signed in to their own shop: offer the demo instead.
  if (shopId === "de300000-0000-4000-8000-000000000001") {
    return (
      <main className="wrap" style={{ maxWidth: 560, padding: "48px 16px", display: "grid", gap: 14 }}>
        <h1 style={{ fontSize: 24 }}>Paytoken demo shop</h1>
        <p style={{ margin: 0 }}>This link opens the Paytoken demo dashboard.</p>
        <a className="btn btn-red" href="/demo?go=1">▶ Open the demo</a>
        <a className="btn" href="/dashboard">Go to my own shop</a>
      </main>
    );
  }
  const who = String(user?.email || "");
  const shown = who.endsWith("@staff.paytoken.app") ? `📱 ${who.split("@")[0]}` : who;
  const again = async () => {
    await supabaseBrowser().auth.signOut({ scope: "local" }).catch(() => {});
    window.location.replace(`/login?next=${encodeURIComponent(window.location.pathname)}`);
  };
  return (
    <main className="wrap" style={{ maxWidth: 560, padding: "48px 16px", display: "grid", gap: 14 }}>
      <h1 style={{ fontSize: 24 }}>This shop isn&apos;t on this login</h1>
      <p style={{ margin: 0 }}>You&apos;re signed in as <b>{shown || "—"}</b>. This shop belongs to a different login, or the shop was removed.</p>
      <div className="row" style={{ gap: 10 }}>
        <button type="button" className="btn btn-red" onClick={again}>Sign in with the right account</button>
        <a className="btn" href="/dashboard">Shops on this login</a>
      </div>
      <p className="muted" style={{ margin: 0, fontSize: 14 }}>తప్పు అకౌంట్‌తో సైన్ ఇన్ అయ్యారు. సరైన అకౌంట్‌తో మళ్ళీ సైన్ ఇన్ చేయండి.</p>
    </main>
  );
}

// Loads the shop for the signed-in owner or staff member, frames it with the sidebar, then renders children(shop, reload).
// page: which page this is (decides the title and who may open it).
export default function ShopFrame({ shopId, page = "kot", actions, children }) {
  const user = useOwner();
  const [shop, reload] = useShop(shopId, user);
  if (shop === undefined) return <div className="ad-root own"><PaytokenLoader /></div>;
  if (!shop || shop.role === "none") return <NoAccess user={user} shopId={shopId} />;
  const allowed = canSee(shop.role, page);
  const body = (
    <OwnerShell shop={shop} page={page} actions={allowed ? actions : null} status={allowed ? <OpenStatus shop={shop} compact /> : null}>
      {shop.role === "owner" && <PlanNotice shop={shop} reload={reload} page={page} />}
      {shop.is_demo && <DemoBar shop={shop} />}
      {!allowed ? <div className="card">{OWNER_TEXT.en.notForRole}</div> : shop.is_demo && DEMO_LOCKED_PAGES[page] ? <DemoLocked page={page} />
        : shop.role === "owner" && !shop.is_demo ? <KycGate shop={shop}>{children(shop, reload)}</KycGate> : children(shop, reload)}
    </OwnerShell>
  );
  return shop.role === "owner" && !shop.is_demo ? <AgreementGate shop={shop}>{body}</AgreementGate> : body;
}
