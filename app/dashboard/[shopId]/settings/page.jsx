"use client";
import { use, useEffect, useState } from "react";
import ShopFrame from "@/components/owner/ShopFrame";
import ShopHours from "@/components/owner/ShopHours";
import ShopPhoto from "@/components/owner/ShopPhoto";
import ShopInstagram from "@/components/owner/ShopInstagram";
import LoyaltySettings from "@/components/owner/LoyaltySettings";
import NightPrices from "@/components/owner/NightPrices";
import WhatsAppOrders from "@/components/owner/WhatsAppOrders";
import GrowthSettings from "@/components/owner/GrowthSettings";
import BillSettings from "@/components/owner/BillSettings";
import PrinterPanel from "@/components/owner/PrinterPanel";
import DataExport from "@/components/owner/DataExport";
import OnlinePayments from "@/components/owner/OnlinePayments";
import WalletSettings from "@/components/owner/WalletSettings";
import ShopSwitches from "@/components/owner/ShopSwitches";
import MenuStyle from "@/components/owner/MenuStyle";
import RewardPoints from "@/components/owner/RewardPoints";
import OffersCard from "@/components/owner/OffersCard";
import PlanBilling from "@/components/owner/PlanBilling";
import { hasFeature } from "@/lib/features";
import { supabaseBrowser } from "@/lib/supabaseBrowser";
import { useTr } from "@/components/owner/OwnerShell";

// Owner settings in one place: taking orders, opening hours, bill & GST, customer extras, plan.
function Settings({ shop, reload }) {
  const tr = useTr();
  const [items, setItems] = useState(null);
  useEffect(() => {
    supabaseBrowser().from("menu_items").select("id, name, price, available, counter_only").eq("shop_id", shop.id).order("sort_order").then(({ data }) => setItems(data || []));
  }, [shop.id]);
  const toggleOrders = async (v) => {
    await supabaseBrowser().from("shops").update({ accepting_orders: v }).eq("id", shop.id);
    reload();
  };
  return (
    <div style={{ display: "grid", gap: 16, maxWidth: 980 }}>
      {(shop.role || "owner") === "owner" && <nav className="set-nav" aria-label={tr("Jump to")}>
        {[["plan", "💳 " + tr("Plan & billing")], ["switches", "⚡ " + tr("All switches")], ["menu-style", "✨ " + tr("Customer menu")], ["offers", "🎉 " + tr("Offers")], ["points", "🎁 " + tr("Reward points")], ["online-payments", "🔗 " + tr("Online payments")], ["hours", "⏰ " + tr("Shop hours")], ["wallet", "👛 " + tr("Prepaid wallet")], ["bill", "🧾 " + tr("Bill & GST")], ["growth", "📈 " + tr("Customers & growth")], ["export", "📤 " + tr("Your data")]]
          .map(([id, label]) => <a key={id} href={`#${id}`} className="set-nav-a">{label}</a>)}
      </nav>}
      {(shop.role || "owner") !== "owner" && (
        <div className="card row" style={{ justifyContent: "space-between" }}>
        <label className="row" style={{ gap: 10, fontWeight: 700 }}>
          <input type="checkbox" checked={shop.accepting_orders} onChange={(e) => toggleOrders(e.target.checked)} style={{ width: 22, minHeight: 22 }} />
          {tr("Taking QR orders now")}
        </label>
        <span className="ad-muted" style={{ fontSize: 14 }}>
          {tr("Payments:")} {tr(shop.payment_mode === "test" ? "test mode (no real money)" : shop.payment_mode === "cashfree" ? "live (Cashfree)" : "live")}
          {shop.allow_cash ? tr(" · cash at counter allowed") : ""}
        </span>
      </div>
      )}
      <PlanBilling shop={shop} />
      <ShopSwitches shop={shop} onChange={reload} />
      <MenuStyle shop={shop} onChange={reload} />
      <OffersCard shop={shop} />
      <RewardPoints shop={shop} onChange={reload} />
      {["owner", "manager"].includes(shop.role || "owner") && <OnlinePayments shop={shop} onChange={reload} />}
      {["owner", "manager"].includes(shop.role || "owner") && <ShopPhoto shop={shop} onChange={reload} />}
      <ShopHours shop={shop} onChange={reload} />
      {shop.role === "owner" && <ShopInstagram shop={shop} onChange={reload} />}
      {shop.role === "owner" && <WalletSettings shop={shop} />}
      {shop.role === "owner" && <LoyaltySettings shop={shop} onChange={reload} />}
      {shop.role === "owner" && <NightPrices shop={shop} onChange={reload} />}
      {shop.role === "owner" && hasFeature(shop, "wa_order") && <WhatsAppOrders shop={shop} onChange={reload} />}
      <div id="bill" className="set-anchor"><BillSettings shop={shop} onChange={reload} /></div>
      {(hasFeature(shop, "print") || hasFeature(shop, "tables")) && <PrinterPanel allowAuto={hasFeature(shop, "print")} />}
      <div id="growth" className="set-anchor">{items && <GrowthSettings shop={shop} items={items} onChange={reload} />}</div>
      <div id="export" className="set-anchor"><DataExport shop={shop} /></div>
      <p className="ad-muted" style={{ fontSize: 13 }}>{tr("Your shop agreement:")} <a href="/shop-agreement" target="_blank" rel="noreferrer">{tr("read it here")}</a>.</p>
    </div>
  );
}

export default function SettingsPage({ params }) {
  const { shopId } = use(params);
  return <ShopFrame shopId={shopId} page="settings">{(shop, reload) => <Settings shop={shop} reload={reload} />}</ShopFrame>;
}
