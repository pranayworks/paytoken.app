"use client";
import { useEffect, useState } from "react";
import { SHOP_MSGS } from "@/lib/shopMsgs";
import { cleanRequests, REQUEST_ICONS, REQUEST_EN } from "@/lib/requests";
import { indiaTime, rupees, isNight } from "@/lib/format";
import { handOver } from "@/components/kot/TokenMatch";
import { supabaseBrowser } from "@/lib/supabaseBrowser";
import { slotLabel, isOnTheWay } from "@/lib/schedule";
import { useTr, useOwnerText } from "@/components/owner/OwnerShell";
import { translateServer } from "@/lib/ownerTe";

// One order on the KOT screen.
// Online orders: Ready -> Hand over.
// Cash orders:   Ready -> Cash received -> Hand over (hand over is locked until cash is collected).
export default function KotTicket({ order, shopId, onPrint, onDone }) {
  const tr = useTr();
  const { lang } = useOwnerText();
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);
  const [finish, setFinish] = useState(null); // null = closed; else { [itemIndex]: qty ran out }
  const [cashOffer, setCashOffer] = useState(0);
  const [soldOut, setSoldOut] = useState(true); // also take the item off the menu // Cashfree couldn't refund: offer "gave cash back"
  const canRefund = order.status === "paid" && order.items.some((i) => i.qty > 0);
  const ready = !!order.ready_at;
  // On-my-way orders: minutes until the customer arrives (negative = late), refreshed every 30 s.
  const onWay = isOnTheWay(order) && order.status === "paid";
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => { if (!onWay) return; const iv = setInterval(() => setNow(Date.now()), 30000); return () => clearInterval(iv); }, [onWay]);
  const mins = onWay ? Math.round((new Date(order.pickup_at).getTime() - now) / 60000) : 0;
  // Follow-up message to the customer ("ready, come collect", "5 more minutes").
  const [msgOpen, setMsgOpen] = useState(false);
  const [sent, setSent] = useState(Array.isArray(order.shop_msgs) ? order.shop_msgs : []);
  const sendMsg = async (key) => {
    setBusy(true); setMsg("");
    const { data } = await supabaseBrowser().auth.getSession();
    const r = await fetch(`/api/shops/${shopId}/orders/${order.id}/message`, { method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${data.session?.access_token || ""}` }, body: JSON.stringify({ key }) }).catch(() => null);
    const j = r ? await r.json().catch(() => ({})) : {};
    setBusy(false);
    if (r?.ok) { setSent((x) => [...x, { key, at: new Date().toISOString() }]); setMsgOpen(false); setMsg(j.pushed ? tr("✓ Sent to the customer's phone and token page.") : tr("✓ Shown on the customer's token page (their phone alerts are off).")); }
    else setMsg(tr(j.error || "Something went wrong."));
  };
  const cash = order.payment_mode === "cash";
  const cashDue = cash && !order.cash_received_at;
  const onTab = order.payment_mode === "table" && !order.cash_received_at; // dine-in: on the table's bill, paid at the end
  // Paid to the shop's own UPI ID: tick "UPI received" (soundbox / UPI app) before handing over.
  const upi = order.payment_mode === "upi";
  const upiDue = upi && !order.upi_ok_at;
  const upiAnswer = async (received) => {
    if (!received && !confirm(tr("Mark ₹{amount} (code {code}) as NOT received? Token #{t} is cancelled.", { amount: order.amount, code: order.upi_code || "", t: order.token }))) return;
    setBusy(true); setMsg("");
    const { data } = await supabaseBrowser().auth.getSession();
    const r = await fetch(`/api/shops/${shopId}/upi-check`, { method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${data.session?.access_token || ""}` }, body: JSON.stringify({ orderId: order.id, received }) }).catch(() => null);
    const j = r ? await r.json().catch(() => ({})) : {};
    setBusy(false);
    setMsg(r?.ok ? (received ? tr("UPI received. You can hand it over now.") : tr("Marked not received. Token cancelled.")) : tr(j.error || "Something went wrong."));
    onDone();
  };

  const rpc = async (name, okMsg = "") => {
    setBusy(true);
    const { data, error } = await supabaseBrowser().rpc(name, { p_shop_id: shopId, p_token: order.token });
    setMsg(error || !data?.ok ? error?.message || data?.message : okMsg);
    // Ready: buzz the customer's phone too (if they turned on alerts). Never holds up the counter.
    if (name === "mark_ready" && !error && data?.ok) {
      const send = () => supabaseBrowser().auth.getSession().then(({ data: sd }) => fetch(`/api/shops/${shopId}/orders/${order.id}/ready-alert`, {
        method: "POST", headers: { Authorization: `Bearer ${sd.session?.access_token || ""}` },
      })).then((r) => { if (!r.ok) throw new Error(); });
      send().catch(() => setTimeout(() => send().catch(() => {}), 4000)); // one retry; the server also re-sends missed alerts
    }
    setBusy(false);
    onDone();
  };
  const done = async () => {
    setBusy(true);
    const r = await handOver(shopId, order.token);
    setMsg(r.ok ? "" : r.message);
    setBusy(false);
    onDone();
  };
  const noShow = async () => {
    if (!window.confirm(tr("Customer didn't come for token #{t}? It will be cancelled (no cash was paid).", { t: order.token }))) return;
    setBusy(true); setMsg("");
    const { data } = await supabaseBrowser().auth.getSession();
    const r = await fetch(`/api/shops/${shopId}/orders/${order.id}/no-show`, { method: "POST", headers: { Authorization: `Bearer ${data.session?.access_token || ""}` } }).catch(() => null);
    const j = r ? await r.json().catch(() => ({})) : {};
    setBusy(false);
    if (!r?.ok) setMsg(j.error || tr("Something went wrong."));
    onDone();
  };
  const cancel = () => {
    const why = onTab ? tr("It comes off the table's bill.") : tr("Only do this if the customer never came to pay.");
    if (window.confirm(tr("Cancel token #{t}? {why}", { t: order.token, why }))) rpc("cancel_cash_order");
  };

  const refundTotal = finish ? order.items.reduce((n, it, i) => n + (finish[i] || 0) * (Number(it.price) || 0), 0) : 0;
  const sendRefund = async (cashBack = false) => {
    const lines = Object.entries(finish || {}).filter(([, q]) => q > 0).map(([i, q]) => ({ i: Number(i), qty: q }));
    if (!lines.length) return;
    const what = lines.map((l) => `${l.qty} × ${order.items[l.i].name}`).join(", ");
    if (!cashBack && !window.confirm(tr("Refund {what} on token #{t}?", { what, t: order.token }))) return;
    setBusy(true); setMsg("");
    const { data } = await supabaseBrowser().auth.getSession();
    const r = await fetch(`/api/shops/${shopId}/orders/${order.id}/refund`, {
      method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${data.session?.access_token || ""}` },
      body: JSON.stringify({ lines, cashBack, soldOut }),
    }).catch(() => null);
    const j = r ? await r.json().catch(() => ({})) : { error: tr("No internet. Please try again.") };
    setBusy(false);
    if (r?.ok) { setMsg("✓ " + j.message); setFinish(null); setCashOffer(0); onDone(); return; }
    setMsg(j.error || tr("Something went wrong."));
    setCashOffer(j.code === "refundFailed" ? j.amount : 0);
  };

  const edge = cashDue ? "#f5b301" : upiDue ? "#2563eb" : ready ? "var(--ok)" : "var(--tur)";
  return (
    <div className="card" style={{ borderLeft: `8px solid ${edge}`, display: "flex", flexDirection: "column", gap: 10 }}>
      <div className="row" style={{ justifyContent: "space-between", alignItems: "baseline" }}>
        <span style={{ fontSize: 36, fontWeight: 800, color: "var(--red)" }}>#{order.token}</span>
        <span className="muted" style={{ fontSize: 14 }}>
          {indiaTime(order.paid_at)} · {tr(onTab ? "On table bill {amt}" : order.payment_mode === "table" ? "Table paid {amt}" : upiDue ? "UPI to check {amt}" : cashDue ? "Cash {amt}" : cash ? "Cash paid {amt}" : "Paid {amt}", { amt: rupees(order.amount) })}
        </span>
      </div>
      {(order.table_no || order.pickup_at || order.parent_id || isNight(order)) && (
        <div className="row" style={{ gap: 8 }}>
          {isNight(order) && <span className="kot-added kot-night">🌙 {tr("From last night")}</span>}
          {order.parent_id && <span className="kot-added">➕ {tr("Added to token #{t}", { t: order.token })}</span>}
          {order.table_no && <span className="kot-table">🍽️ {tr("Table {n}", { n: order.table_no })}</span>}
          {order.pickup_at && <span className="kot-later">{isOnTheWay(order) ? `🛵 ${tr("On the way · arriving {time}", { time: slotLabel(order.pickup_at) })}` : `⏰ ${tr("Ready by {time}", { time: slotLabel(order.pickup_at) })}`}</span>}
        </div>
      )}
      {onWay && (
        <div className={`kot-onway${mins < 0 ? " late" : mins <= 3 ? " soon" : ""}`} role="note">
          <strong>🛵 {tr("ON MY WAY order")}</strong>
          <span>{mins > 0 ? tr("Arrives in about {n} min ({time}). Start making it so it's ready.", { n: mins, time: slotLabel(order.pickup_at) }) : mins === 0 ? tr("Arriving now. Keep it ready.") : tr("{n} min late. Send a message?", { n: -mins })}</span>
        </div>
      )}
      {(order.requests?.length > 0 || order.request_note) && (
        <div className="kot-requests" role="note">
          <strong>🛍️ {tr("Customer asks for:")}</strong>
          <span>{[...cleanRequests(order.requests).map((c) => `${REQUEST_ICONS[c]} ${tr(REQUEST_EN[c])}`), ...(order.request_note ? [`✏️ “${order.request_note}”`] : [])].join(" · ")}</span>
        </div>
      )}
      {cashDue && (
        <div className="kot-cash" role="note">
          <strong>💵 {tr("CASH ORDER · collect {amt}", { amt: rupees(order.amount) })}</strong>
          <span>{tr("Customer pays at the counter. Hand over only after you take the cash.")}</span>
          {order.paid_at && <small className="muted">{tr("Cancels by itself if nobody comes within 30 minutes.")}</small>}
        </div>
      )}
      {upiDue && (
        <div className="kot-upi" role="note">
          <strong>💳 {tr("UPI {amt} to your UPI ID · note Paytoken {code}", { amt: rupees(order.amount), code: order.upi_code || "" })}</strong>
          <span>{tr("Check your soundbox or UPI app, then tap UPI received. Never trust the customer's phone screen.")}</span>
        </div>
      )}
      {upi && !upiDue && <span className="okmsg" style={{ fontSize: 14 }}>✓ {tr("UPI {amt} received", { amt: rupees(order.amount) })}</span>}
      {cash && !cashDue && <span className="okmsg" style={{ fontSize: 14 }}>✓ {tr("Cash {amt} received", { amt: rupees(order.amount) })}</span>}
      {ready && <span className="okmsg" style={{ fontSize: 14 }}>{tr("Ready · customer notified")}</span>}
      <ul style={{ margin: 0, paddingLeft: 20 }}>
        {order.items.map((i, idx) => (
          <li key={idx} style={i.qty <= 0 ? { textDecoration: "line-through", opacity: 0.6 } : undefined}>
            <strong>{i.qty > 0 ? i.qty : i.refunded}</strong> × {i.name}
            {i.who && <span className="kot-who"> 👤 {i.who}</span>}
            {i.refunded > 0 && <span className="kot-refunded"> {tr("{n} refunded", { n: i.refunded })}</span>}
            {i.notes?.length > 0 && <div className="notes" style={{ fontSize: 15 }}>{i.notes.join(" · ")}</div>}
          </li>
        ))}
      </ul>
      {finish && (
        <div className="kot-finish">
          <b>{tr("Which item ran out?")}</b>
          {order.items.map((it, i) => it.qty > 0 && (
            <div key={i} className="row kot-finish-row">
              <span style={{ flex: 1 }}>{it.name} <span className="muted">₹{it.price}</span></span>
              <button type="button" className="btn-soft" aria-label={`Less ${it.name}`} onClick={() => setFinish({ ...finish, [i]: Math.max(0, (finish[i] || 0) - 1) })}>−</button>
              <b style={{ minWidth: 34, textAlign: "center" }}>{finish[i] || 0}/{it.qty}</b>
              <button type="button" className="btn-soft" aria-label={`More ${it.name}`} onClick={() => setFinish({ ...finish, [i]: Math.min(it.qty, (finish[i] || 0) + 1) })}>+</button>
            </div>
          ))}
          <p className="muted" style={{ margin: 0, fontSize: 13 }}>
            {order.payment_mode === "cashfree" ? tr("Money goes back to the customer's UPI / card by itself.") : cash && !cashDue ? tr("You'll give this back in cash.") : cashDue || onTab ? tr("The customer will pay less.") : ""}
          </p>
          <label className="row" style={{ gap: 6, fontSize: 14 }}><input type="checkbox" checked={soldOut} onChange={(e) => setSoldOut(e.target.checked)} style={{ width: 20, minHeight: 20 }} /> {tr("Also mark it sold out on the menu")}</label>
          <div className="row" style={{ gap: 8 }}>
            <button type="button" className="btn-soft" onClick={() => { setFinish(null); setCashOffer(0); }}>{tr("Cancel")}</button>
            <button type="button" className="btn-red" disabled={busy || refundTotal <= 0} onClick={() => sendRefund(false)}>{tr("Refund {amt}", { amt: rupees(refundTotal) })}</button>
          </div>
          {cashOffer > 0 && <button type="button" className="btn-cash" disabled={busy} onClick={() => sendRefund(true)}>💵 {tr("I gave {amt} back in cash", { amt: rupees(cashOffer) })}</button>}
        </div>
      )}
      {msgOpen && (
        <div className="kot-msgs" role="group" aria-label={tr("Message customer")}>
          {SHOP_MSGS.map((m) => <button key={m.key} type="button" className="btn-soft" disabled={busy} onClick={() => sendMsg(m.key)}>{tr(m.en)}</button>)}
        </div>
      )}
      {sent.length > 0 && <small className="muted">💬 {tr("{n} message(s) sent to the customer", { n: sent.length })}</small>}
      {msg && <p className={msg.startsWith("✓") || msg === tr("Cash received. You can hand it over now.") || msg === tr("UPI received. You can hand it over now.") ? "okmsg" : "err"} style={{ margin: 0 }}>{translateServer(lang, msg)}</p>}
      <div className="kot-actions">
        {onPrint && <button className="btn-soft" onClick={() => onPrint(order)} aria-label={`Print KOT for token ${order.token}`}>{tr("Print")}</button>}
        {!ready && <button className="btn-tur" disabled={busy} onClick={() => rpc("mark_ready")}>{tr("Ready")}</button>}
        {order.status === "paid" && <button className={onWay ? "btn-tur" : "btn-soft"} disabled={busy} onClick={() => setMsgOpen((v) => !v)}>💬 {tr("Message customer")}</button>}
        {canRefund && !finish && <button className="btn-soft" disabled={busy} onClick={() => { setFinish({}); setMsg(""); }}>{tr("😔 Item finished?")}</button>}
        {onTab && <button className="btn-soft" disabled={busy} onClick={cancel} aria-label={`Cancel unpaid token ${order.token}`}>{tr("Cancel")}</button>}
        {cashDue && <button className="btn-soft" disabled={busy} onClick={noShow} aria-label={`Customer didn't come for token ${order.token}`}>🚶 {tr("Didn't come")}</button>}
        {upiDue && <button className="btn-soft" disabled={busy} onClick={() => upiAnswer(false)} aria-label={`UPI not received for token ${order.token}`}>❌ {tr("Not received")}</button>}
        {upiDue ? (
          <button className="btn-upi kot-main" disabled={busy} onClick={() => upiAnswer(true)}>💳 {tr("UPI received {amt}", { amt: rupees(order.amount) })}</button>
        ) : cashDue ? (
          <button className="btn-cash kot-main" disabled={busy} onClick={() => rpc("mark_cash_received", tr("Cash received. You can hand it over now."))}>
            💵 {tr("Cash received {amt}", { amt: rupees(order.amount) })}
          </button>
        ) : (
          <button className="btn-ok kot-main" disabled={busy} onClick={done}>{order.table_no ? tr("Served to Table {n}", { n: order.table_no }) : tr("Hand over #{t}", { t: order.token })}</button>
        )}
      </div>
    </div>
  );
}
