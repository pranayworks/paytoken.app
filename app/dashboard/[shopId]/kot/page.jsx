"use client";
import { use } from "react";
import ShopFrame from "@/components/owner/ShopFrame";
import KotBoard from "@/components/kot/KotBoard";
import TableRequests from "@/components/kot/TableRequests";
import OrderAlerts from "@/components/kot/OrderAlerts";
import QuickSwitches from "@/components/kot/QuickSwitches";

export default function KotPage({ params }) {
  const { shopId } = use(params);
  return <ShopFrame shopId={shopId} page="kot">{(shop) => <><QuickSwitches shop={shop} /><OrderAlerts shop={shop} /><TableRequests shop={shop} /><KotBoard shop={shop} /></>}</ShopFrame>;
}
