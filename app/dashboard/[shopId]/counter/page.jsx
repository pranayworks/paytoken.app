"use client";
import { use } from "react";
import ShopFrame from "@/components/owner/ShopFrame";
import CounterOrder from "@/components/owner/CounterOrder";

export default function CounterPage({ params }) {
  const { shopId } = use(params);
  return <ShopFrame shopId={shopId} page="counter">{(shop) => <CounterOrder shop={shop} />}</ShopFrame>;
}
