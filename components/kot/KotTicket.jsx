"use client";
import { useState } from "react";
import { indiaTime, rupees } from "@/lib/format";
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
  const ready = !!order.ready_at;
  const cash = order.payment_mode === "cash";
  const cashDue = cash && !order.cash_received_at;
  const onTab = order.payment_mode === "table" && !order.cash_received_at; // dine-in: on the table's bill, paid at the end

  const rpc = async (name, okMsg = "") => {
    setBusy(true);
    const { data, error } = await supabaseBrowser().rpc(name, { p_shop_id: shopId, p_token: order.token });
    setMsg(error || !data?.ok ? error?.message || data?.message : okMsg);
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
  const cancel = () => {
    const why = onTab ? tr("It comes off the table's bill.") : tr("Only do this if the customer never came to pay.");
    if (window.confirm(tr("Cancel token #{t}? {why}", { t: order.token, why }))) rpc("cancel_cash_order");
  };

  const edge = cashDue ? "#f5b301" : ready ? "var(--ok)" : "var(--tur)";
  return (
    <div className="card" style={{ borderLeft: `8px solid ${edge}`, display: "flex", flexDirection: "column", gap: 10 }}>
      <div className="row" style={{ justifyContent: "space-between", alignItems: "baseline" }}>
        <span style={{ fontSize: 36, fontWeight: 800, color: "var(--red)" }}>#{order.token}</span>
        <span className="muted" style={{ fontSize: 14 }}>
          {indiaTime(order.paid_at)} · {tr(onTab ? "On table bill {amt}" : order.payment_mode === "table" ? "Table paid {amt}" : cashDue ? "Cash {amt}" : cash ? "Cash paid {amt}" : "Paid {amt}", { amt: rupees(order.amount) })}
        </span>
      </div>
      {(order.table_no || order.pickup_at) && (
        <div className="row" style={{ gap: 8 }}>
          {order.table_no && <span className="kot-table">🍽️ {tr("Table {n}", { n: order.table_no })}</span>}
          {order.pickup_at && <span className="kot-later">{isOnTheWay(order) ? `🛵 ${tr("On the way · arriving {time}", { time: slotLabel(order.pickup_at) })}` : `⏰ ${tr("Ready by {time}", { time: slotLabel(order.pickup_at) })}`}</span>}
        </div>
      )}
      {cashDue && (
        <div className="kot-cash" role="note">
          <strong>💵 {tr("CASH ORDER · collect {amt}", { amt: rupees(order.amount) })}</strong>
          <span>{tr("Customer pays at the counter. Hand over only after you take the cash.")}</span>
        </div>
      )}
      {cash && !cashDue && <span className="okmsg" style={{ fontSize: 14 }}>✓ {tr("Cash {amt} received", { amt: rupees(order.amount) })}</span>}
      {ready && <span className="okmsg" style={{ fontSize: 14 }}>{tr("Ready · customer notified")}</span>}
      <ul style={{ margin: 0, paddingLeft: 20 }}>
        {order.items.map((i, idx) => (
          <li key={idx}>
            <strong>{i.qty}</strong> × {i.name}
            {i.notes?.length > 0 && <div className="notes" style={{ fontSize: 15 }}>{i.notes.join(" · ")}</div>}
          </li>
        ))}
      </ul>
      {msg && <p className={msg === tr("Cash received. You can hand it over now.") ? "okmsg" : "err"} style={{ margin: 0 }}>{translateServer(lang, msg)}</p>}
      <div className="kot-actions">
        {onPrint && <button className="btn-soft" onClick={() => onPrint(order)} aria-label={`Print KOT for token ${order.token}`}>{tr("Print")}</button>}
        {!ready && <button className="btn-tur" disabled={busy} onClick={() => rpc("mark_ready")}>{tr("Ready")}</button>}
        {(cashDue || onTab) && <button className="btn-soft" disabled={busy} onClick={cancel} aria-label={`Cancel unpaid token ${order.token}`}>{tr("Cancel")}</button>}
        {cashDue ? (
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
