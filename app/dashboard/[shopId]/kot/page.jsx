"use client";
import { use } from "react";
import ShopFrame from "@/components/owner/ShopFrame";
import KotBoard from "@/components/kot/KotBoard";
import TableRequests from "@/components/kot/TableRequests";
import OrderAlerts from "@/components/kot/OrderAlerts";
import QuickSwitches from "@/components/kot/QuickSwitches";
import { WalletCash, WalletFind } from "@/components/owner/WalletSettings";

export default function KotPage({ params }) {
  const { shopId } = use(params);
  return <ShopFrame shopId={shopId} page="kot">{(shop) => <><QuickSwitches shop={shop} />{shop.wallet_on && ["owner", "manager"].includes(shop.role) && <details className="card wallet-kot"><summary>👛 Wallet: add cash · find · reset PIN</summary><WalletCash shop={shop} bonus={shop.wallet_bonus || 0} /><div style={{ height: 10 }} /><WalletFind shop={shop} /></details>}<OrderAlerts shop={shop} /><TableRequests shop={shop} /><KotBoard shop={shop} /></>}</ShopFrame>;
}
