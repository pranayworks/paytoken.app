"use client";
import CashChecks from "@/components/owner/CashChecks";
import MoneyToBank from "@/components/owner/MoneyToBank";
import UnhappyCustomers from "@/components/owner/UnhappyCustomers";
import FestivalNudge from "@/components/owner/FestivalNudge";
import PlanBilling from "@/components/owner/PlanBilling";
import StockReminder from "@/components/owner/StockReminder";
import TodaysSpecial from "@/components/owner/TodaysSpecial";
import { WalletOverview } from "@/components/owner/WalletReports";
import VoiceSummary from "@/components/owner/VoiceSummary";
import { use, useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { IndianRupee, Receipt, Armchair, ChefHat, CalendarClock, BookOpen, QrCode, Users } from "lucide-react";
import ShopFrame from "@/components/owner/ShopFrame";
import { useOwnerText } from "@/components/owner/OwnerShell";
import WaiterCalls from "@/components/kot/WaiterCalls";
import { Stat, Panel } from "@/components/admin/ui";
import { supabaseBrowser } from "@/lib/supabaseBrowser";
import { hasFeature } from "@/lib/features";
import { rupees, indiaTime, todayOrNight } from "@/lib/format";

const todayIndia = () => new Date(Date.now() + 5.5 * 3600000).toISOString().slice(0, 10);

// Today at a glance: sales, orders, tables in use, kitchen queue, next bookings, and what to set up next.
function Overview({ shop }) {
  const { w } = useOwnerText();
  const [r, setR] = useState(null);
  const [live, setLive] = useState({ tables: 0, amount: 0, pending: 0, bookings: [] });
  const load = useCallback(async () => {
    const sb = supabaseBrowser();
    const [rep, pend, tabs, books] = await Promise.all([
      sb.rpc("sales_report", { p_shop_id: shop.id, p_day: todayIndia() }),
      sb.from("orders").select("id", { count: "exact", head: true }).eq("shop_id", shop.id).or(todayOrNight()).eq("status", "paid"), // waiting, incl. last night's
      sb.from("table_sessions").select("id").eq("shop_id", shop.id).in("status", ["open", "billed", "paid"]),
      sb.from("table_reservations").select("id, name, guests, reserve_at, table_no").eq("shop_id", shop.id).eq("status", "booked").gte("reserve_at", new Date().toISOString()).order("reserve_at").limit(5),
    ]);
    setR(rep.data || null);
    setLive({ tables: tabs.data?.length || 0, amount: rep.data?.open_tables?.amount || 0, pending: pend.count || 0, bookings: books.data || [] });
  }, [shop.id]);
  useEffect(() => { load(); const id = setInterval(load, 30000); return () => clearInterval(id); }, [load]);

  const base = `/dashboard/${shop.id}`;
  const tables = hasFeature(shop, "tables") && Number(shop.table_count || 0) > 0;
  const steps = [
    [Number(shop.table_count || 0) > 0 || !hasFeature(shop, "tables"), "Set your tables and print table QR codes", `${base}/tables`],
    [!!shop.gstin || shop.gst_percent === 0, "Add bill details (name, address, GSTIN)", `${base}/settings`],
    [!!shop.opens_at, "Set opening hours", `${base}/settings`],
  ].filter(([done]) => !done);

  return (
    <div style={{ display: "grid", gap: 16 }}>
      <WaiterCalls shopId={shop.id} />
      {r && Number(r.today?.orders) > 0 && <VoiceSummary shop={shop} report={r} />}
      <div className="ad-stats">
        <Stat icon={IndianRupee} label={`${w.revenue} · ${w.todayStats}`} value={r ? rupees(r.today?.revenue || 0) : "…"} hint={r ? `Yesterday ${rupees(r.yesterday?.revenue || 0)}` : ""} tone="green" />
        <Stat icon={Receipt} label={w.ordersToday} value={r ? r.today?.orders || 0 : "…"} hint={r?.cash_pending?.orders ? `${r.cash_pending.orders} cash to collect` : "Paid and served"} tone="blue" />
        <Stat icon={ChefHat} label={w.pending} value={live.pending} hint="Waiting to be served" tone="amber" />
        {tables && <Stat icon={Armchair} label={w.openTables} value={`${live.tables} / ${shop.table_count}`} hint={live.amount ? `${rupees(live.amount)} not paid yet` : "All bills settled"} />}
      </div>
      {steps.length > 0 && (
        <Panel title="Finish setting up">
          <ul className="own-steps">{steps.map(([, label, href]) => <li key={label}><Link href={href}>{label} →</Link></li>)}</ul>
        </Panel>
      )}
      <div className="own-two">
        <Panel title="Quick actions">
          <div className="own-quick">
            <Link href={`${base}/kot`}><ChefHat size={20} /> {w.nav.kot}</Link>
            {tables && <Link href={`${base}/tables`}><Armchair size={20} /> {w.nav.tables}</Link>}
            {tables && <Link href={`${base}/reservations`}><CalendarClock size={20} /> {w.nav.reservations}</Link>}
            <Link href={`${base}/menu`}><BookOpen size={20} /> {w.nav.menu}</Link>
            <Link href={`${base}/qr`}><QrCode size={20} /> {w.nav.qr}</Link>
            {shop.role === "owner" && <Link href={`${base}/staff`}><Users size={20} /> {w.nav.staff}</Link>}
          </div>
        </Panel>
        {tables && (
          <Panel title={`${w.upcoming} · ${w.nav.reservations}`}>
            {live.bookings.length === 0 ? <p className="ad-muted" style={{ margin: 0 }}>No upcoming bookings.</p> : (
              <ul className="own-book">{live.bookings.map((b) => <li key={b.id}><strong>{indiaTime(b.reserve_at)}</strong> {b.name} · {b.guests}{b.table_no ? ` · Table ${b.table_no}` : ""}</li>)}</ul>
            )}
          </Panel>
        )}
      </div>
      <StockReminder shop={shop} />
      <FestivalNudge shop={shop} />
      <UnhappyCustomers shop={shop} />
      <WalletOverview shop={shop} />
      {hasFeature(shop, "wa_order") && <TodaysSpecial shop={shop} />}
      <MoneyToBank shop={shop} />
      <PlanBilling shop={shop} />
      {shop.role === "owner" && <CashChecks shop={shop} limit={3} compact />}
      {r?.items?.length > 0 && (
        <Panel title="Best sellers today">
          <ul className="own-book">{r.items.slice(0, 5).map((i) => <li key={i.name}><strong>{i.qty}×</strong> {i.name} · {rupees(i.revenue)}</li>)}</ul>
        </Panel>
      )}
    </div>
  );
}

export default function OverviewPage({ params }) {
  const { shopId } = use(params);
  return <ShopFrame shopId={shopId} page="overview">{(shop) => <Overview shop={shop} />}</ShopFrame>;
}
