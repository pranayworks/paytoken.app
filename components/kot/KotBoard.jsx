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

export default function KotBoard({ shop, switches = null, alerts = null, tools = null }) {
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
    // Canteen mode (Settings → "Ready step" off): a paid order is ready straight away, so only "Handed over" is left.
    setOrders(shop.ready_step === false ? list.map((o) => (o.status === "paid" && !o.ready_at ? { ...o, ready_at: o.paid_at || o.created_at || new Date().toISOString(), instant: true } : o)) : list);
    if (fresh.length && canPrint && thermal.saved().auto) autoPrint(fresh);
  }, [shop.id, shop.ready_step, cacheKey]); // eslint-disable-line react-hooks/exhaustive-deps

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
  // Newest token on top (default) or oldest first; remembered on this device.
  const [newest, setNewest] = useState(true);
  useEffect(() => { try { setNewest(localStorage.getItem("pt_kot_sort") !== "old"); } catch {} }, []);
  const flipSort = () => setNewest((v) => { try { localStorage.setItem("pt_kot_sort", v ? "old" : "new"); } catch {} return !v; });
  const [toolsOpen, setToolsOpen] = useState(false);
  const pending = orders.filter((o) => o.status === "paid" && !isUpcoming(o))
    .sort((a, b) => (isNight(b) - isNight(a)) || (newest ? b.token - a.token : a.token - b.token));
  const upcoming = orders.filter((o) => o.status === "paid" && isUpcoming(o)).sort((a, b) => new Date(a.pickup_at) - new Date(b.pickup_at));
  const done = orders.filter((o) => o.status === "handed_over").sort((a, b) => b.token - a.token);
  const making = pending.filter((o) => !o.ready_at).length;
  const stats = [
    { k: "pending", label: tr("To make"), value: making, tone: making ? "hot" : "" },
    { k: "ready", label: tr("Ready"), value: pending.length - making, tone: "" },
    ...(upcoming.length ? [{ k: "later", label: tr("For later today"), value: upcoming.length, tone: "" }] : []),
    { k: "done", label: tr("Handed over today"), value: done.length, tone: "" },
    { k: "paid", label: tr("Paid today"), value: rupees(orders.filter((o) => !isNight(o)).reduce((s, o) => s + o.amount, 0)), tone: "money" },
  ];
  const rush = Number(shop.busy_alert) > 0 && making >= Number(shop.busy_alert);

  return (
    <>
      <div className="no-print kot-page">
        <div className="kot-bar">
          <div className="kot-stats">
            {stats.map((x) => <div key={x.k} className={`kot-stat ${x.tone}`}><b>{x.value}</b><span>{x.label}</span></div>)}
          </div>
          <div className="kot-bar-actions">
            {switches}
            {shop.delivery_on === true && <>
              <a className="kot-chip swiggy" href={`/dashboard/${shop.id}/counter?delivery=swiggy`}>🛵 {tr("+ Swiggy order")}</a>
              <a className="kot-chip zomato" href={`/dashboard/${shop.id}/counter?delivery=zomato`}>🍽️ {tr("+ Zomato order")}</a>
            </>}
            <button type="button" className="kot-chip" onClick={flipSort} aria-label={tr("Change order")}>{newest ? `⬆ ${tr("Newest first")}` : `⬇ ${tr("Oldest first")}`}</button>
            <button type="button" className={`kot-chip kot-tools-btn${toolsOpen ? " on" : ""}`} onClick={() => setToolsOpen((v) => !v)} aria-expanded={toolsOpen}>🧰 {tr("Tools")}</button>
          </div>
        </div>

        <div className="kot-alerts">
          {offline && (
            <div className="kot-offline" role="alert">
              📡 {tr("No internet. Showing orders saved at {time}. New orders will appear as soon as the internet is back.", { time: new Date(offline).toLocaleTimeString("en-IN", { timeZone: "Asia/Kolkata", hour: "numeric", minute: "2-digit" }) })}
            </div>
          )}
          <NewOrderAlert pending={unseen} onSeen={() => setUnseen([])} />
          {hasFeature(shop, "tables") && Number(shop.table_count || 0) > 0 && <WaiterCalls shopId={shop.id} />}
          {rush && (
            <div className="kot-rush" role="alert">
              <strong>🔥 {tr("Rush: {n} orders waiting", { n: making })}</strong>
              <span>{tr("Customers see the longer wait on the menu.")}</span>
              {shop.accepting_orders && ["owner", "manager"].includes(shop.role || "owner") && (
                <button type="button" onClick={async () => { if (!confirm(tr("Pause QR orders for now? Customers will see \"Please order at the counter\". Turn it back on in Settings."))) return; const { data: sd } = await supabaseBrowser().auth.getSession(); await fetch(`/api/shops/${shop.id}/pause`, { method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${sd.session?.access_token || ""}` }, body: JSON.stringify({ qr: false }) }).catch(() => {}); location.reload(); }}>⏸ {tr("Pause QR orders")}</button>
              )}
            </div>
          )}
          {alerts}
        </div>

        <div className={`kot-cols${toolsOpen ? " tools-open" : ""}`}>
          <section className="kot-orders" aria-label={tr("Orders")}>
            {pending.length === 0 ? (
              <div className="kot-empty">
                <div aria-hidden="true">☕</div>
                <b>{tr("No orders right now")}</b>
                <span>{tr("No pending orders. Paid orders appear here with their token number.")}</span>
              </div>
            ) : (
              <div className="kot-grid">{pending.map((o) => <KotTicket key={o.id} order={o} shopId={shop.id} onPrint={canPrint ? print : null} onDone={load} />)}</div>
            )}
            {upcoming.length > 0 && (
              <>
                <h3 className="kot-h">⏰ {tr("For later today")}</h3>
                <p className="muted" style={{ margin: "0 0 10px", fontSize: 14 }}>{tr("Already paid. Each one moves up to the list above 20 minutes before its time.")}</p>
                <div className="kot-grid">{upcoming.map((o) => <KotTicket key={o.id} order={o} shopId={shop.id} onPrint={canPrint ? print : null} onDone={load} />)}</div>
              </>
            )}
            <h3 className="kot-h">{tr("Handed over today")} <small>{done.length}</small></h3>
            <div className="kot-done">
              {done.length ? done.map((o) => <span key={o.id}>#{o.token}<small>{rupees(o.amount)}</small></span>) : <span className="muted">{tr("None yet.")}</span>}
            </div>
          </section>
          <aside className="kot-rail" aria-label={tr("Tools")}>
            <MakeNow orders={pending.filter((o) => !o.ready_at)} />
            <CashCount shop={shop} />
            <TokenMatch shopId={shop.id} onDone={load} />
            <FindPayment shopId={shop.id} onFound={load} />
            <SoldOutPanel shopId={shop.id} />
            <StockReminder shop={shop} />
            <Leaderboard shopId={shop.id} />
            {canPrint && <PrinterPanel compact allowAuto />}
            {tools}
          </aside>
        </div>
      </div>
      <KotSlip order={printing} shopName={shop.name} />
    </>
  );
}

