"use client";
import { use } from "react";
import ShopFrame from "@/components/owner/ShopFrame";
import KotBoard from "@/components/kot/KotBoard";
import TableRequests from "@/components/kot/TableRequests";
import OrderAlerts from "@/components/kot/OrderAlerts";
import QuickSwitches from "@/components/kot/QuickSwitches";
import { WalletCounter } from "@/components/owner/WalletSettings";

export default function KotPage({ params }) {
  const { shopId } = use(params);
  return <ShopFrame shopId={shopId} page="kot">{(shop) => <><QuickSwitches shop={shop} />{shop.wallet_on && ["owner", "manager"].includes(shop.role) && <details className="card wallet-kot" open><summary>👛 Wallet: money back · add cash · find · reset PIN</summary><div style={{ height: 10 }} /><WalletCounter shop={shop} /></details>}<OrderAlerts shop={shop} /><TableRequests shop={shop} /><KotBoard shop={shop} /></>}</ShopFrame>;
}
