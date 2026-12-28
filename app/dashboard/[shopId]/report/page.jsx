"use client";
import { use } from "react";
import ShopFrame from "@/components/owner/ShopFrame";
import SalesReport from "@/components/owner/SalesReport";
import { WalletReport } from "@/components/owner/WalletReports";

export default function ReportPage({ params }) {
  const { shopId } = use(params);
  return <ShopFrame shopId={shopId} page="report">{(shop) => <><SalesReport shop={shop} /><div style={{ height: 14 }} /><WalletReport shop={shop} /></>}</ShopFrame>;
}
