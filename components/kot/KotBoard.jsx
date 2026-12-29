"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { hasFeature } from "@/lib/features";
import { selectCompat } from "@/lib/dbCompat";
import { supabaseBrowser } from "@/lib/supabaseBrowser";
import { indiaToday, rupees, todayOrNight, isNight } from "@/lib/format";
import TokenMatch from "@/components/kot/TokenMatch";
import FindPayment from "@/components/kot/FindPayment";
import MakeNow from "@/components/kot/MakeNow";
import StockReminder from "@/components/owner/StockReminder";
import KotTicket from "@/components/kot/KotTicket";
import KotSlip from "@/components/kot/KotSlip";
import NewOrderAlert from "@/components/kot/NewOrderAlert";
import SoldOutPanel from "@/components/kot/SoldOutPanel";
import WaiterCalls from "@/components/kot/WaiterCalls";
import Leaderboard from "@/components/kot/Leaderboard";
import { isUpcoming } from "@/lib/schedule";
import PrinterPanel from "@/components/owner/PrinterPanel";
import CashCount from "@/components/owner/CashCount";
import * as thermal from "@/lib/thermal";
import { kotLines } from "@/lib/receipt";
import { useTr } from "@/components/owner/OwnerShell";

export default function KotBoard({ shop }) {
  const tr = useTr();
  const [orders, setOrders] = useState([]);
  const [unseen, setUnseen] = useState([]); // new paid tokens staff haven't acknowledged
  const [printing, setPrinting] = useState(null);
  const seen = useRef(null);
  const [offline, setOffline] = useState(null); // time of the last good refresh while the internet is down
  const cacheKey = `pt_kot_${shop.id}`;
  const canPrint = hasFeature(shop, "print");
  // Orders already printed by themselves on this device today, so a reload doesn't print them twice.
  const printedKey = `pt_printed_${shop.id}`;
  const printed = () => { try { const v = JSON.parse(localStorage.getItem(printedKey) || "null"); return v?.day === indiaToday() ? v.ids : []; } catch { return []; } };
  const markPrinted = (id) => { try { localStorage.setItem(printedKey, JSON.stringify({ day: indiaToday(), ids: [...printed(), id].slice(-400) })); } catch {} };
  const autoPrint = async (list) => {
    const done = new Set(printed());
    for (const o of list) {
      if (done.has(o.id)) continue;
      if (!(await thermal.printLines(kotLines(o, shop.name)))) return; // printer away: staff can tap Print
      markPrinted(o.id);
    }
  };

  const load = useCallback(async () => {
    let data = null, failed = false;
    try {
      // Gives up after 8 s: without internet the request can keep retrying for a long time.
      const r = await Promise.race([
        selectCompat((c) => supabaseBrowser().from("orders").select(c)
          .eq("shop_id", shop.id).or(todayOrNight()).in("status", ["paid", "handed_over"]).order("token"),
          "id, day, token, items, amount, status, paid_at, payment_ref, ready_at, payment_mode, cash_received_at, table_no, pickup_at, requests, request_note, parent_id, shop_msgs, platform_ref, tip", ["platform_ref", "tip", "cash_received_at", "table_no", "pickup_at", "requests", "request_note", "parent_id", "shop_msgs"]),
        new Promise((resolve) => setTimeout(() => resolve({ error: { message: "timeout" } }), 8000)),
      ]);
      if (r.error) failed = true; else data = r.data;
    } catch { failed = true; }
    // Internet drop: keep showing the last orders we had (saved on this device) instead of a blank screen.
    if (failed || (typeof navigator !== "undefined" && navigator.onLine === false)) {
      try {
        const saved = JSON.parse(localStorage.getItem(cacheKey) || "null");
        if (saved?.day === indiaToday()) { setOrders(saved.orders); setOffline(saved.at); }
        else setOffline(Date.now());
      } catch { setOffline(Date.now()); }
      return;
    }
    setOffline(null);
    try { localStorage.setItem(cacheKey, JSON.stringify({ day: indiaToday(), at: Date.now(), orders: data || [] })); } catch {}
    // Last night's waiting orders first (they are the oldest), then today's by token.
    const list = [...(data || [])].sort((a, b) => (isNight(b) - isNight(a)) || (a.token - b.token));
    // Orders already on screen when the KOT opens don't ring; only ones that arrive after.
    const fresh = seen.current ? list.filter((o) => o.status === "paid" && !seen.current.has(o.id)) : [];
    seen.current = new Set(list.map((o) => o.id));
    const stillPaid = new Set(list.filter((o) => o.status === "paid").map((o) => o.token));
    setUnseen((u) => [...u.filter((t) => stillPaid.has(t)), ...fresh.map((o) => o.token)]);
    setOrders(list);
    if (fresh.length && canPrint && thermal.saved().auto) autoPrint(fresh);
  }, [shop.id, cacheKey]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    load();
    const sb = supabaseBrowser();
    const channel = sb
      .channel(`kot-${shop.id}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "orders", filter: `shop_id=eq.${shop.id}` }, load)
      .subscribe();
    const poll = setInterval(load, 15000); // backup in case the live connection drops
    window.addEventListener("online", load);
    window.addEventListener("offline", load);
    return () => { sb.removeChannel(channel); clearInterval(poll); window.removeEventListener("online", load); window.removeEventListener("offline", load); };
  }, [shop.id, load]);

  // Thermal printer first (no print screen); the normal browser print when none is connected.
  const print = async (o) => {
    if (await thermal.printLines(kotLines(o, shop.name))) { markPrinted(o.id); return; }
    setPrinting(o);
    setTimeout(() => window.print(), 60);
  };

  const [, tick] = useState(0);
  useEffect(() => { const id = setInterval(() => tick((n) => n + 1), 60000); return () => clearInterval(id); }, []); // later orders move up on time
  const pending = orders.filter((o) => o.status === "paid" && !isUpcoming(o));
  const upcoming = orders.filter((o) => o.status === "paid" && isUpcoming(o)).sort((a, b) => new Date(a.pickup_at) - new Date(b.pickup_at));
  const done = orders.filter((o) => o.status === "handed_over");
  const stats = [[tr("Pending"), pending.length], ...(upcoming.length ? [[tr("For later today"), upcoming.length]] : []), [tr("Handed over today"), done.length], [tr("Paid today"), rupees(orders.filter((o) => !isNight(o)).reduce((s, o) => s + o.amount, 0))]];

  return (
    <>
      <div className="no-print">
        {offline && (
          <div className="kot-offline" role="alert">
            📡 {tr("No internet. Showing orders saved at {time}. New orders will appear as soon as the internet is back.", { time: new Date(offline).toLocaleTimeString("en-IN", { timeZone: "Asia/Kolkata", hour: "numeric", minute: "2-digit" }) })}
          </div>
        )}
        {canPrint && <PrinterPanel compact allowAuto />}
        <CashCount shop={shop} />
        <NewOrderAlert pending={unseen} onSeen={() => setUnseen([])} />
        {hasFeature(shop, "tables") && Number(shop.table_count || 0) > 0 && <WaiterCalls shopId={shop.id} />}
        {shop.delivery_on === true && (
          <div className="kot-delivery-add">
            <a className="btn btn-swiggy" href={`/dashboard/${shop.id}/counter?delivery=swiggy`}>🛵 {tr("+ Swiggy order")}</a>
            <a className="btn btn-zomato" href={`/dashboard/${shop.id}/counter?delivery=zomato`}>🍽️ {tr("+ Zomato order")}</a>
          </div>
        )}
        <TokenMatch shopId={shop.id} onDone={load} />
        <FindPayment shopId={shop.id} onFound={load} />
        <SoldOutPanel shopId={shop.id} />
        <StockReminder shop={shop} />
        {Number(shop.busy_alert) > 0 && pending.filter((o) => !o.ready_at).length >= Number(shop.busy_alert) && (
          <div className="kot-rush" role="alert">
            <strong>🔥 {tr("Rush: {n} orders waiting", { n: pending.filter((o) => !o.ready_at).length })}</strong>
            <span>{tr("Customers see the longer wait on the menu.")}</span>
            {shop.accepting_orders && ["owner", "manager"].includes(shop.role || "owner") && (
              <button type="button" onClick={async () => { if (!confirm(tr("Pause QR orders for now? Customers will see \"Please order at the counter\". Turn it back on in Settings."))) return; const { data: sd } = await supabaseBrowser().auth.getSession(); await fetch(`/api/shops/${shop.id}/pause`, { method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${sd.session?.access_token || ""}` }, body: JSON.stringify({ qr: false }) }).catch(() => {}); location.reload(); }}>⏸ {tr("Pause QR orders")}</button>
            )}
          </div>
        )}
        <MakeNow orders={pending.filter((o) => !o.ready_at)} />
        <Leaderboard shopId={shop.id} />
        <div className="row" style={{ gap: 32, margin: "8px 0 18px" }}>
          {stats.map(([label, value]) => (
            <div key={label}><div style={{ fontSize: 30, fontWeight: 800 }}>{value}</div><div className="muted" style={{ fontSize: 14 }}>{label}</div></div>
          ))}
        </div>
        {pending.length === 0 ? (
          <p className="card muted">{tr("No pending orders. Paid orders appear here with their token number.")}</p>
        ) : (
          <div className="grid">{pending.map((o) => <KotTicket key={o.id} order={o} shopId={shop.id} onPrint={canPrint ? print : null} onDone={load} />)}</div>
        )}
        {upcoming.length > 0 && (
          <>
            <h3 style={{ margin: "28px 0 4px" }}>⏰ {tr("For later today")}</h3>
            <p className="muted" style={{ margin: "0 0 10px", fontSize: 14 }}>{tr("Already paid. Each one moves up to the list above 20 minutes before its time.")}</p>
            <div className="grid">{upcoming.map((o) => <KotTicket key={o.id} order={o} shopId={shop.id} onPrint={canPrint ? print : null} onDone={load} />)}</div>
          </>
        )}
        <h3 style={{ margin: "28px 0 8px" }}>{tr("Handed over today")}</h3>
        <div className="row" style={{ gap: 6 }}>
          {done.length ? done.map((o) => (
            <span key={o.id} className="btn-soft" style={{ padding: "4px 10px", borderRadius: 8, fontWeight: 600 }}>#{o.token} · {rupees(o.amount)}</span>
          )) : <span className="muted">{tr("None yet.")}</span>}
        </div>
      </div>
      <KotSlip order={printing} shopName={shop.name} />
    </>
  );
}

