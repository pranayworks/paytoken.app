"use client";
import { useCallback, useEffect, useMemo, useState } from "react";
import { supabaseBrowser } from "@/lib/supabaseBrowser";
import * as thermal from "@/lib/thermal";
import { billLines } from "@/lib/receipt";
import { rupees, indiaTime } from "@/lib/format";
import { useOwnerText } from "@/components/owner/OwnerShell";
import WaiterCalls from "@/components/kot/WaiterCalls";

const minsSince = (t) => Math.max(0, Math.round((Date.now() - new Date(t).getTime()) / 60000));
const PAYERS = ["owner", "manager", "cashier"];

// Live floor plan: every table, who's sitting, their running bill, and the actions for each step.
export default function TableBoard({ shop }) {
  const { w } = useOwnerText();
  const [sessions, setSessions] = useState([]);
  const [orders, setOrders] = useState([]);
  const [bookings, setBookings] = useState([]);
  const [missing, setMissing] = useState(false);
  const [pick, setPick] = useState(null); // table number
  const [busy, setBusy] = useState(false);
  const [pays, setPays] = useState([]); // bill payments made from the table QR (checked with the gateway)
  const [msg, setMsg] = useState(null);
  const [, tick] = useState(0);
  const count = Number(shop.table_count || 0);
  const canPay = PAYERS.includes(shop.role || "owner");

  const load = useCallback(async () => {
    const sb = supabaseBrowser();
    const startDay = new Date(Date.now() - 2 * 3600000).toISOString();
    const endDay = new Date(Date.now() + 18 * 3600000).toISOString();
    const [s, r] = await Promise.all([
      sb.from("table_sessions").select("*").eq("shop_id", shop.id).in("status", ["open", "billed", "paid"]),
      sb.from("table_reservations").select("*").eq("shop_id", shop.id).eq("status", "booked").gte("reserve_at", startDay).lte("reserve_at", endDay).order("reserve_at"),
    ]);
    if (s.error) { setMissing(true); return; }
    setMissing(false);
    setSessions(s.data || []);
    setBookings(r.data || []);
    const ids = (s.data || []).map((x) => x.id);
    if (!ids.length) { setPays([]); return setOrders([]); }
    const [{ data }, p] = await Promise.all([
      sb.from("orders").select("id, token, items, amount, status, ready_at, paid_at, session_id").in("session_id", ids).order("paid_at"),
      sb.from("table_payments").select("id, session_id, amount, status, payment_ref, created_at, paid_at").in("session_id", ids),
    ]);
    setOrders(data || []);
    setPays(p.error ? [] : p.data || []);
  }, [shop.id]);

  useEffect(() => {
    load();
    const sb = supabaseBrowser();
    const ch = sb.channel(`tables-${shop.id}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "table_sessions", filter: `shop_id=eq.${shop.id}` }, load)
      .on("postgres_changes", { event: "*", schema: "public", table: "orders", filter: `shop_id=eq.${shop.id}` }, load)
      .on("postgres_changes", { event: "*", schema: "public", table: "table_reservations", filter: `shop_id=eq.${shop.id}` }, load)
      .on("postgres_changes", { event: "*", schema: "public", table: "table_payments", filter: `shop_id=eq.${shop.id}` }, load)
      .subscribe();
    const poll = setInterval(load, 15000);
    const clock = setInterval(() => tick((n) => n + 1), 30000);
    return () => { sb.removeChannel(ch); clearInterval(poll); clearInterval(clock); };
  }, [shop.id, load]);

  const tables = useMemo(() => Array.from({ length: count }, (_, i) => {
    const n = i + 1;
    const s = sessions.find((x) => x.table_no === n) || null;
    const os = s ? orders.filter((o) => o.session_id === s.id && (o.status === "paid" || o.status === "handed_over")) : [];
    const booking = bookings.find((b) => b.table_no === n && new Date(b.reserve_at).getTime() - Date.now() < 3 * 3600000) || null;
    const state = s ? s.status : booking ? "reserved" : "empty";
    const ps = s ? pays.filter((p) => p.session_id === s.id) : [];
    const paidOnline = ps.filter((p) => p.status === "paid").reduce((t, p) => t + p.amount, 0);
    const payingNow = ps.some((p) => p.status === "awaiting" && Date.now() - new Date(p.created_at).getTime() < 15 * 60000);
    return { n, s, os, booking, state, amount: os.reduce((t, o) => t + o.amount, 0), paidOnline, payingNow, onlineRef: ps.find((p) => p.status === "paid")?.payment_ref || "" };
  }), [count, sessions, orders, bookings, pays]);

  const sel = tables.find((t) => t.n === pick) || null;
  const busyCount = tables.filter((t) => t.s).length;

  const rpc = async (name, args, okText) => {
    setBusy(true); setMsg(null);
    const { data, error } = await supabaseBrowser().rpc(name, args);
    setBusy(false);
    if (error) { setMsg({ ok: false, text: /no orders/.test(error.message) ? "No orders on this table yet." : /not your shop/.test(error.message) ? "Your role can't do this. Ask the owner or cashier." : "Could not do that. Please try again." }); return null; }
    if (data && data.ok === false) { setMsg({ ok: false, text: data.message }); return null; }
    if (okText) setMsg({ ok: true, text: okText });
    load();
    return data;
  };

  const printBill = async (t) => {
    // Thermal printer connected on this device: print straight to it, no pop-up.
    if (thermal.status().connected) {
      const b = await rpc("table_bill", { p_session: t.s.id });
      if (!b) return;
      if (await thermal.printLines(billLines(b))) return setMsg({ ok: true, text: `Bill printed for ${w.table(t.n)}.` });
      setMsg({ ok: false, text: "Printer not reachable. Opening the normal print screen." });
      window.open(`/dashboard/${shop.id}/bill/${t.s.id}?print=1`, "_blank");
      return;
    }
    const win = window.open("", "_blank"); // open now, so the browser doesn't block the pop-up
    const b = await rpc("table_bill", { p_session: t.s.id }, `Bill printed for ${w.table(t.n)}.`);
    if (b && win) win.location.href = `/dashboard/${shop.id}/bill/${t.s.id}?print=1`;
    else if (win) win.close();
  };
  const reprintPaid = async (t) => {
    if (thermal.status().connected) {
      const { data } = await supabaseBrowser().rpc("table_bill_data", { p_session: t.s.id });
      if (data && (await thermal.printLines(billLines(data)))) return setMsg({ ok: true, text: `Bill printed for ${w.table(t.n)}.` });
    }
    window.open(`/dashboard/${shop.id}/bill/${t.s.id}?print=1`, "_blank");
  };
  const settle = (t, method) => {
    const due = Math.max(0, t.amount - (t.paidOnline || 0));
    const upiNote = method === "upi" ? "\n\nOnly press OK after you see the money in YOUR UPI app or bank. Never accept a screenshot. Tip: ask guests to pay from the table QR, which marks the bill paid by itself." : "";
    if (!window.confirm(`${w.table(t.n)}: received ${rupees(due)} by ${method.toUpperCase()}?${upiNote}`)) return;
    rpc("table_settle", { p_session: t.s.id, p_method: method }, `${w.table(t.n)} paid by ${method.toUpperCase()}. Clear the table when the guests leave.`);
  };
  const clear = async (t) => {
    const r = await rpc("table_clear", { p_session: t.s.id }, `${w.table(t.n)} is free again.`);
    if (r) setPick(null);
  };

  if (count === 0) return null;
  if (missing) return <div className="card">Table bills need the latest database update (022). Ask Paytoken to run it.</div>;

  return (
    <div style={{ display: "grid", gap: 16 }}>
      <WaiterCalls shopId={shop.id} />
      <div className="tb-legend">
        <span><i className="dot empty" /> {w.empty} ({count - busyCount - tables.filter((t) => t.state === "reserved").length})</span>
        <span><i className="dot open" /> {w.occupied} ({tables.filter((t) => t.state === "open").length})</span>
        <span><i className="dot billed" /> {w.billed} ({tables.filter((t) => t.state === "billed").length})</span>
        <span><i className="dot paid" /> {w.paid.split(" ·")[0]} ({tables.filter((t) => t.state === "paid").length})</span>
        <span><i className="dot reserved" /> {w.reserved} ({tables.filter((t) => t.state === "reserved").length})</span>
      </div>
      <div className={`tb-wrap${sel ? " with-panel" : ""}`}>
        <div className="tb-grid">
          {tables.map((t) => (
            <button key={t.n} type="button" className={`tb-card ${t.state}`} aria-pressed={pick === t.n} onClick={() => { setPick(t.n); setMsg(null); }}>
              <div className="tb-num">{t.n}</div>
              <div className="tb-state">{t.state === "empty" ? w.empty : t.state === "reserved" ? w.reserved : t.state === "open" ? w.occupied : t.state === "billed" ? w.billed : w.paid}</div>
              {t.s && <div className="tb-meta">{rupees(t.amount)} · {w.since(minsSince(t.s.opened_at))}</div>}
              {t.s && <div className="tb-meta">{w.orders(t.os.length)}{t.s.guest_name ? ` · ${t.s.guest_name}` : ""}</div>}
              {t.s?.paid_online && <div className="tb-meta"><span className="tb-online">✓ Paid online</span></div>}
              {t.payingNow && !t.s?.paid_online && <div className="tb-meta"><span className="tb-online" style={{ background: "#fef3c7", color: "#92400e" }}>⏳ Paying online…</span></div>}
              {!t.s && t.booking && <div className="tb-meta">{indiaTime(t.booking.reserve_at)} · {t.booking.name} ({t.booking.guests})</div>}
            </button>
          ))}
        </div>
        {sel && (
          <section className="tb-panel" aria-label={w.table(sel.n)}>
            <div className="tb-panel-head">
              <h2>{w.table(sel.n)}</h2>
              <button type="button" className="ad-btn small" onClick={() => setPick(null)}>✕</button>
            </div>
            {msg && <p className={msg.ok ? "okmsg" : "err"} role="status">{msg.text}</p>}
            {!sel.s && <SeatForm t={sel} w={w} busy={busy} onSeat={(name, guests) => rpc("table_open", { p_shop: shop.id, p_table: sel.n, p_name: name, p_guests: guests, p_reservation: sel.booking?.id || null }, `${w.table(sel.n)} seated.`)} />}
            {sel.s && (
              <>
                <p className="muted" style={{ margin: 0 }}>
                  {sel.s.guest_name && <strong>{sel.s.guest_name} · </strong>}{sel.s.guests ? `${sel.s.guests} ${w.guests.toLowerCase()} · ` : ""}since {indiaTime(sel.s.opened_at)}
                  {sel.s.bill_no ? ` · Bill #${sel.s.bill_no}` : ""}
                </p>
                {sel.os.length === 0 ? <p className="muted">{w.noOrders}</p> : (
                  <ul className="tb-orders">
                    {sel.os.map((o) => (
                      <li key={o.id}>
                        <div className="tb-order-head"><strong>#{o.token}</strong><span>{indiaTime(o.paid_at)}</span><span className={o.status === "handed_over" ? "tag ok" : "tag"}>{o.status === "handed_over" ? w.served : w.cooking}</span></div>
                        {o.items.filter((i) => i.qty > 0).map((i, k) => <div key={k} className="tb-line"><span>{i.qty} × {i.name}{i.who ? ` · ${i.who}` : ""}{i.notes?.length ? ` (${i.notes.join(", ")})` : ""}</span><span>{rupees(i.qty * i.price)}</span></div>)}
                      </li>
                    ))}
                  </ul>
                )}
                <div className="tb-total"><span>{w.runningBill}</span><strong>{rupees(sel.amount)}</strong></div>
                {sel.s.paid_online && (
                  <p className="tb-online" style={{ margin: 0 }}>✓ Paid online from the table QR · confirmed by the payment gateway{sel.onlineRef ? ` · ${sel.onlineRef}` : ""}</p>
                )}
                {!sel.s.paid_online && sel.paidOnline > 0 && <p className="tb-online" style={{ margin: 0 }}>Paid online {rupees(sel.paidOnline)} · still due {rupees(Math.max(0, sel.amount - sel.paidOnline))}</p>}
                {sel.payingNow && !sel.s.paid_online && <p className="ad-muted" style={{ margin: 0 }}>⏳ The guest is paying this bill online right now. It turns paid by itself once the bank confirms. Don&apos;t take payment twice.</p>}
                <div className="tb-actions">
                  {(sel.state === "open" || sel.state === "billed") && sel.os.length > 0 && (
                    <button type="button" className="ad-btn" disabled={busy} onClick={() => printBill(sel)}>🧾 {sel.state === "billed" ? w.reprint : w.printBill}</button>
                  )}
                  {sel.state === "paid" && <button type="button" className="ad-btn" onClick={() => reprintPaid(sel)}>🧾 {w.reprint}</button>}
                  {canPay && (sel.state === "open" || sel.state === "billed") && sel.os.length > 0 && (
                    <div className="tb-pay">
                      <span>{w.takePay}:</span>
                      <button type="button" className="ad-btn primary" disabled={busy || sel.payingNow} onClick={() => settle(sel, "cash")}>{w.payCash}</button>
                      <button type="button" className="ad-btn primary" disabled={busy || sel.payingNow} onClick={() => settle(sel, "upi")}>{w.payUpi}</button>
                      <button type="button" className="ad-btn primary" disabled={busy || sel.payingNow} onClick={() => settle(sel, "card")}>{w.payCard}</button>
                    </div>
                  )}
                  {sel.state === "paid" && <button type="button" className="ad-btn success" disabled={busy} onClick={() => clear(sel)}>✓ {w.clear}</button>}
                  {sel.os.length === 0 && <button type="button" className="ad-btn" disabled={busy} onClick={() => clear(sel)}>{w.freeTable}</button>}
                </div>
              </>
            )}
          </section>
        )}
      </div>
    </div>
  );
}

function SeatForm({ t, w, busy, onSeat }) {
  const [name, setName] = useState(t.booking?.name || "");
  const [guests, setGuests] = useState(String(t.booking?.guests || 2));
  return (
    <form className="tb-seat" onSubmit={(e) => { e.preventDefault(); onSeat(name.trim(), Number(guests) || null); }}>
      {t.booking && <p className="tb-booking">📅 {w.reserved}: <strong>{t.booking.name}</strong> · {t.booking.guests} · {indiaTime(t.booking.reserve_at)}{t.booking.phone ? ` · ${t.booking.phone}` : ""}</p>}
      <label>{w.name}<input value={name} onChange={(e) => setName(e.target.value)} maxLength={60} placeholder="Optional" /></label>
      <label>{w.guests}<input type="number" min={1} max={50} value={guests} onChange={(e) => setGuests(e.target.value)} /></label>
      <button className="ad-btn primary" disabled={busy}>{t.booking ? w.seatBooking : w.seat}</button>
      <p className="ad-muted" style={{ margin: 0, fontSize: 13 }}>Guests can also just scan the table&apos;s QR and order: the table opens by itself.</p>
    </form>
  );
}
