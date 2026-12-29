import { notFound } from "next/navigation";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { selectCompat } from "@/lib/dbCompat";
import { isUuid } from "@/lib/format";
import { safeEqual } from "@/lib/secure";
import PrintButton from "./PrintButton";
import { gstInside } from "@/lib/gst";

export const dynamic = "force-dynamic";
export const metadata = { title: "Bill · Paytoken", robots: { index: false } };

const money = (n) => { const x = Number(n || 0); return `₹${Number.isInteger(x) ? x.toLocaleString("en-IN") : x.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`; };
const PAID = { cashfree: "UPI / card (online)", test: "Test payment", cash: "Cash", phonepe: "UPI (online)" };

// A customer's bill for one order (for office claims): open from the token page, then Print → Save as PDF.
export default async function BillPage({ params, searchParams }) {
  const { orderId } = await params;
  const { c } = await searchParams;
  if (!isUuid(orderId) || typeof c !== "string" || c.length > 64) notFound();
  const db = supabaseAdmin();
  const { data: o } = await selectCompat((cols) => db.from("orders").select(cols).eq("id", orderId).maybeSingle(),
    "id, shop_id, token, day, items, amount, discount, status, payment_mode, payment_ref, paid_at, cash_received_at, access_code, refunded_amount, tip",
    ["discount", "refunded_amount", "cash_received_at", "tip"]);
  if (!o || !safeEqual(o.access_code, c) || !["paid", "handed_over"].includes(o.status)) notFound();
  if (o.payment_mode === "cash" && !o.cash_received_at && o.status !== "handed_over") notFound(); // not paid yet
  const { data: s } = await selectCompat((cols) => db.from("shops").select(cols).eq("id", o.shop_id).maybeSingle(),
    "name, area, bill_name, bill_address, bill_phone, gstin, bill_footer, gst_percent", ["bill_name", "bill_address", "bill_phone", "gstin", "bill_footer", "gst_percent"]);
  const items = (o.items || []).filter((i) => i.qty > 0);
  const sub = items.reduce((n, i) => n + i.qty * i.price, 0);
  const when = new Date(o.paid_at || Date.now()).toLocaleString("en-IN", { timeZone: "Asia/Kolkata", day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit" });
  const billNo = `PT-${o.day?.replace(/-/g, "") || ""}-${o.token}`;
  // GST bill: the shop has a GSTIN and a GST rate. QR counter prices include GST, so the tax is shown inside what was paid.
  const tip = Number(o.tip) || 0; // the staff's tip is not food: no GST on it
  const net = Math.max(0, (Number(o.amount) || 0) - (Number(o.refunded_amount) || 0) - tip);
  const gst = s?.gstin && Number(s?.gst_percent) > 0 && o.payment_mode !== "table" ? gstInside(net, s.gst_percent) : null;
  return (
    <main className="bill-page">
      <div className="bill-sheet">
        <h1>{s?.bill_name || s?.name || "Shop"}</h1>
        {(s?.bill_address || s?.area) && <p>{s.bill_address || s.area}</p>}
        {s?.bill_phone && <p>Phone: {s.bill_phone}</p>}
        {s?.gstin && <p>GSTIN: {s.gstin}</p>}
        {gst && <p className="bill-title"><b>TAX INVOICE</b></p>}
        <hr />
        <div className="bill-row"><span>Bill no.</span><b>{billNo}</b></div>
        <div className="bill-row"><span>Date</span><span>{when}</span></div>
        <div className="bill-row"><span>Token</span><span>#{o.token}</span></div>
        <hr />
        <table>
          <thead><tr><th style={{ textAlign: "left" }}>Item</th><th>Qty</th><th>Rate</th><th style={{ textAlign: "right" }}>Amount</th></tr></thead>
          <tbody>
            {items.map((i, k) => (
              <tr key={k}><td>{i.name}{i.notes?.length ? <small> ({i.notes.join(", ")})</small> : null}</td><td style={{ textAlign: "center" }}>{i.qty}</td><td style={{ textAlign: "center" }}>{money(i.price)}</td><td style={{ textAlign: "right" }}>{money(i.qty * i.price)}</td></tr>
            ))}
          </tbody>
        </table>
        <hr />
        {o.discount > 0 && <><div className="bill-row"><span>Subtotal</span><span>{money(sub)}</span></div><div className="bill-row"><span>Reward discount</span><span>−{money(o.discount)}</span></div></>}
        {gst && <>
          <div className="bill-row"><span>Taxable value</span><span>{money(gst.taxable)}</span></div>
          <div className="bill-row"><span>CGST @ {gst.rate / 2}%</span><span>{money(gst.cgst)}</span></div>
          <div className="bill-row"><span>SGST @ {gst.rate / 2}%</span><span>{money(gst.sgst)}</span></div>
        </>}
        {tip > 0 && <div className="bill-row"><span>Tip for the staff (no GST)</span><span>{money(tip)}</span></div>}
        <div className="bill-row bill-total"><span>Total paid{gst ? " (incl. GST)" : ""}</span><b>{money(o.amount)}</b></div>
        <div className="bill-row"><span>Paid by</span><span>{PAID[o.payment_mode] || o.payment_mode}{o.payment_ref && !["CASH", "REWARD"].includes(o.payment_ref) ? ` · Ref ${o.payment_ref}` : ""}</span></div>
        {o.refunded_amount > 0 && <div className="bill-row"><span>Refunded</span><span>{money(o.refunded_amount)}</span></div>}
        <hr />
        <p className="bill-foot">{s?.bill_footer || "Thank you! Visit again."}</p>
        <p className="bill-foot small">Ordered & paid with Paytoken · paytoken-app.vercel.app</p>
      </div>
      <PrintButton />
    </main>
  );
}
