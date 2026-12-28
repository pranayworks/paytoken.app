import { indiaTime, rupees } from "@/lib/format";
import { slotLabel } from "@/lib/schedule";
import { cleanRequests, REQUEST_EN } from "@/lib/requests";

// Printed on a 58mm thermal printer. Hidden on screen (see .slip in globals.css).
export default function KotSlip({ order, shopName }) {
  if (!order) return null;
  const line = { display: "flex", justifyContent: "space-between" };
  return (
    <div className="slip">
      <div style={{ textAlign: "center", fontWeight: 700 }}>{shopName}</div>
      <div style={{ textAlign: "center" }}>KOT · {indiaTime(order.paid_at)}</div>
      <div style={{ textAlign: "center", fontSize: 28, fontWeight: 700, margin: "4px 0" }}>TOKEN {order.token}</div>
      {order.table_no && <div style={{ textAlign: "center", fontSize: 22, fontWeight: 700 }}>TABLE {order.table_no}</div>}
      {order.pickup_at && <div style={{ textAlign: "center", fontWeight: 700 }}>READY BY {slotLabel(order.pickup_at).toUpperCase()}</div>}
      <div style={{ borderTop: "1px dashed #000" }} />
      {order.items.filter((i) => i.qty > 0).map((i, idx) => (
        <div key={idx}>
          <div style={line}><span>{i.qty} x {i.name}</span><span>{rupees(i.qty * i.price)}</span></div>
          {i.who && <div style={{ fontWeight: 800 }}>&gt; for {i.who}</div>}
          {i.notes?.length > 0 && <div style={{ fontWeight: 700 }}>  * {i.notes.join(", ")}</div>}
        </div>
      ))}
      {(order.requests?.length > 0 || order.request_note) && (
        <div style={{ fontWeight: 800, margin: "2px 0" }}>
          ** GIVE: {[...cleanRequests(order.requests).map((c) => REQUEST_EN[c].toUpperCase()), ...(order.request_note ? [`"${order.request_note}"`] : [])].join(", ")} **
        </div>
      )}
      <div style={{ borderTop: "1px dashed #000" }} />
      {order.payment_mode === "cash" && !order.cash_received_at ? (
        <>
          <div style={{ ...line, fontWeight: 700, fontSize: 16 }}><span>CASH - COLLECT</span><span>{rupees(order.amount)}</span></div>
          <div style={{ textAlign: "center", fontWeight: 700 }}>** COLLECT CASH BEFORE HANDING OVER **</div>
        </>
      ) : (
        <>
          <div style={{ ...line, fontWeight: 700 }}><span>{order.payment_mode === "cash" ? "PAID (CASH)" : "PAID"}</span><span>{rupees(order.amount)}</span></div>
          {order.payment_mode !== "cash" && <div style={{ textAlign: "center" }}>{order.payment_ref}</div>}
        </>
      )}
    </div>
  );
}
