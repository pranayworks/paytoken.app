"use client";
import { use } from "react";
import ShopFrame from "@/components/owner/ShopFrame";
import KotBoard from "@/components/kot/KotBoard";
import TableRequests from "@/components/kot/TableRequests";
import OrderAlerts from "@/components/kot/OrderAlerts";
import QuickSwitches from "@/components/kot/QuickSwitches";
import { WalletCounter, WalletWaiting } from "@/components/owner/WalletSettings";

export default function KotPage({ params }) {
  const { shopId } = use(params);
  return (
    <ShopFrame shopId={shopId} page="kot">
      {(shop) => (
        <KotBoard shop={shop}
          switches={<QuickSwitches shop={shop} compact />}
          alerts={<><TableRequests shop={shop} />{shop.wallet_on && ["owner", "manager"].includes(shop.role) && <WalletWaiting shop={shop} />}</>}
          tools={<>
            <OrderAlerts shop={shop} />
            {shop.wallet_on && ["owner", "manager"].includes(shop.role) && <details className="card wallet-kot"><summary>👛 Wallet: money back · add cash · find · reset PIN</summary><div style={{ height: 10 }} /><WalletCounter shop={shop} /></details>}
          </>} />
      )}
    </ShopFrame>
  );
}
