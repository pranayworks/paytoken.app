"use client";
import { use } from "react";
import ShopFrame from "@/components/owner/ShopFrame";
import StockBook from "@/components/owner/StockBook";

export default function StockPage({ params }) {
  const { shopId } = use(params);
  return <ShopFrame shopId={shopId} page="stock">{(shop) => <StockBook shop={shop} />}</ShopFrame>;
}
