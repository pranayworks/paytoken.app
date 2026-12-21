"use client";
import { useOwner, useShop } from "@/components/owner/useOwner";
import PlanNotice from "@/components/owner/PlanNotice";
import OpenStatus from "@/components/owner/OpenStatus";
import AgreementGate from "@/components/owner/AgreementGate";
import OwnerShell from "@/components/owner/OwnerShell";
import { canSee, OWNER_TEXT } from "@/lib/ownerText";
import PaytokenLoader from "@/components/brand/PaytokenLoader";

// Loads the shop for the signed-in owner or staff member, frames it with the sidebar, then renders children(shop, reload).
// page: which page this is (decides the title and who may open it).
export default function ShopFrame({ shopId, page = "kot", actions, children }) {
  const user = useOwner();
  const [shop, reload] = useShop(shopId, user);
  if (shop === undefined) return <div className="ad-root own"><PaytokenLoader /></div>;
  if (!shop || shop.role === "none") return <main className="wrap" style={{ padding: 40 }}><p>This shop was not found, or you don&apos;t have access to it.</p></main>;
  const allowed = canSee(shop.role, page);
  const body = (
    <OwnerShell shop={shop} page={page} actions={allowed ? actions : null}>
      {shop.role === "owner" && <PlanNotice shop={shop} reload={reload} />}
      {allowed && <OpenStatus shop={shop} />}
      {allowed ? children(shop, reload) : <div className="card">{OWNER_TEXT.en.notForRole}</div>}
    </OwnerShell>
  );
  return shop.role === "owner" ? <AgreementGate shop={shop}>{body}</AgreementGate> : body;
}
