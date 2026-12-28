"use client";
import { useState } from "react";
import { Download } from "lucide-react";
import { supabaseBrowser } from "@/lib/supabaseBrowser";
import { downloadCsv } from "@/lib/csv";
import { indiaToday } from "@/lib/dates";
import { useTr } from "@/components/owner/OwnerShell";
import { gstInside } from "@/lib/gst";

const PAGE = 1000, MAX_ROWS = 100000;
const day = (t) => (t ? new Date(t).toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" }) : "");
const time = (t) => (t ? new Date(t).toLocaleTimeString("en-IN", { timeZone: "Asia/Kolkata", hour: "2-digit", minute: "2-digit" }) : "");
const STATUS = { awaiting_payment: "Not paid", paid: "Paid", handed_over: "Handed over", cancelled: "Cancelled", expired: "Expired" };

// The shop's own data as spreadsheet files (open in Excel or Google Sheets). Reads only this shop's rows.
export default function DataExport({ shop }) {
  const tr = useTr();
  const today = indiaToday();
  const [from, setFrom] = useState(`${today.slice(0, 8)}01`);
  const [to, setTo] = useState(today);
  const [busy, setBusy] = useState("");
  const [msg, setMsg] = useState(null);
  const range = () => ({ start: new Date(`${from}T00:00:00+05:30`).toISOString(), end: new Date(`${to}T23:59:59.999+05:30`).toISOString() });
  const all = async (build) => {
    const out = [];
    for (let i = 0; i < MAX_ROWS; i += PAGE) {
      const { data, error } = await build().range(i, i + PAGE - 1);
      if (error) throw error;
      out.push(...(data || []));
      if (!data || data.length < PAGE) break;
    }
    return out;
  };
  const run = async (kind, fn) => {
    if (from > to) return setMsg({ ok: false, text: "The From date is after the To date." });
    setBusy(kind); setMsg(null);
    try { const n = await fn(); setMsg({ ok: true, text: n ? `Downloaded ${n.toLocaleString("en-IN")} rows.` : "Nothing in these dates." }); }
    catch { setMsg({ ok: false, text: "Could not download. Please try again." }); }
    setBusy("");
  };
  const sb = () => supabaseBrowser();
  const tag = `${shop.name.replace(/[^\w]+/g, "-").replace(/^-|-$/g, "") || "shop"}_${from}_to_${to}`;

  const gstRate = shop.gstin && Number(shop.gst_percent) > 0 ? Number(shop.gst_percent) : 0;
  const taxed = (r) => ["paid", "handed_over"].includes(r.status) && r.payment_mode !== "table" && r.payment_mode !== "test" && Number(r.amount) > 0;
  const orders = () => run("orders", async () => {
    const { start, end } = range();
    const rows = await all(() => sb().from("orders").select("created_at, paid_at, token, items, amount, payment_mode, payment_ref, status, table_no, handed_over_at")
      .eq("shop_id", shop.id).gte("created_at", start).lte("created_at", end).order("created_at"));
    downloadCsv(`orders_${tag}.csv`, [
      [(r) => day(r.paid_at || r.created_at), "Date"], [(r) => time(r.paid_at || r.created_at), "Time"], ["token", "Token"], [(r) => r.table_no || "", "Table"],
      [(r) => (r.items || []).filter((i) => i.qty > 0).map((i) => `${i.qty} x ${i.name}${i.notes?.length ? ` (${i.notes.join(", ")})` : ""}`).join("; "), "Items"],
      ["amount", "Amount (Rs)"], [(r) => ({ upi: "UPI", cashfree: "UPI", phonepe: "UPI", test: "Test", cash: "Cash", table: "Table bill" })[r.payment_mode] || r.payment_mode, "Paid by"],
      [(r) => STATUS[r.status] || r.status, "Status"], ["payment_ref", "Payment reference"], [(r) => time(r.handed_over_at), "Handed over at"],
      // GST inside the price for paid QR counter orders (table orders are taxed on the table bill instead).
      ...(gstRate > 0 ? [
        [(r) => (taxed(r) ? gstInside(r.amount, gstRate).taxable : ""), "Taxable value (Rs)"],
        [(r) => (taxed(r) ? gstInside(r.amount, gstRate).cgst : ""), `CGST ${gstRate / 2}% (Rs)`],
        [(r) => (taxed(r) ? gstInside(r.amount, gstRate).sgst : ""), `SGST ${gstRate / 2}% (Rs)`],
      ] : []),
    ], rows);
    return rows.length;
  });
  const bills = () => run("bills", async () => {
    const { start, end } = range();
    const rows = await all(() => sb().from("table_sessions").select("opened_at, paid_at, bill_no, table_no, guest_name, guests, status, pay_method, subtotal, cgst, sgst, round_off, total")
      .eq("shop_id", shop.id).gte("opened_at", start).lte("opened_at", end).order("opened_at"));
    downloadCsv(`table_bills_${tag}.csv`, [
      [(r) => day(r.opened_at), "Date"], ["bill_no", "Bill No"], ["table_no", "Table"], ["guest_name", "Guest"], ["guests", "Guests"],
      [(r) => time(r.opened_at), "Seated"], [(r) => time(r.paid_at), "Paid at"], [(r) => (r.pay_method || "").toUpperCase(), "Paid by"],
      ["subtotal", "Taxable (Rs)"], ["cgst", "CGST (Rs)"], ["sgst", "SGST (Rs)"], ["round_off", "Round off"], ["total", "Total (Rs)"], ["status", "Status"],
    ], rows);
    return rows.length;
  });
  const menu = () => run("menu", async () => {
    const rows = await all(() => sb().from("menu_items").select("*").eq("shop_id", shop.id).order("category").order("name"));
    downloadCsv(`menu_${tag.split("_")[0]}_${today}.csv`, [
      ["category", "Category"], ["name", "Item"], ["price", "Price (Rs)"], [(r) => ({ veg: "Veg", nonveg: "Non-veg", egg: "Egg" })[r.diet] || "", "Veg / non-veg"],
      [(r) => (r.available ? "Yes" : "No"), "Available"], [(r) => r.stock ?? "", "Stock today"], [(r) => r.description || "", "Description"], [(r) => r.photo_url || "", "Photo link"],
    ], rows);
    return rows.length;
  });
  const bookings = () => run("bookings", async () => {
    const { start, end } = range();
    const rows = await all(() => sb().from("table_reservations").select("reserve_at, name, phone, guests, table_no, status, note")
      .eq("shop_id", shop.id).gte("reserve_at", start).lte("reserve_at", end).order("reserve_at"));
    downloadCsv(`reservations_${tag}.csv`, [
      [(r) => day(r.reserve_at), "Date"], [(r) => time(r.reserve_at), "Time"], ["name", "Name"], ["phone", "Phone"], ["guests", "Guests"],
      [(r) => r.table_no || "", "Table"], ["status", "Status"], ["note", "Note"],
    ], rows);
    return rows.length;
  });

  const Btn = ({ k, onClick, children }) => (
    <button type="button" className="btn-soft" disabled={!!busy} onClick={onClick} style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
      <Download size={16} aria-hidden="true" /> {busy === k ? tr("Preparing…") : children}
    </button>
  );
  return (
    <div className="card" style={{ display: "grid", gap: 12 }}>
      <h3 style={{ margin: 0 }}>{tr("Download your data")}</h3>
      <p className="ad-muted" style={{ margin: 0 }}>{tr("Your orders, bills, menu and bookings as spreadsheet files (Excel or Google Sheets). This data is yours: download it any time.")}</p>
      <div className="row" style={{ gap: 12, flexWrap: "wrap" }}>
        <label className="row" style={{ gap: 6 }}>{tr("From")} <input type="date" value={from} max={today} onChange={(e) => setFrom(e.target.value)} /></label>
        <label className="row" style={{ gap: 6 }}>{tr("To")} <input type="date" value={to} max={today} onChange={(e) => setTo(e.target.value)} /></label>
      </div>
      <div className="row" style={{ gap: 8, flexWrap: "wrap" }}>
        <Btn k="orders" onClick={orders}>{tr("Orders")}</Btn>
        {"table_count" in shop && shop.table_count > 0 && <Btn k="bills" onClick={bills}>{tr("Table bills (GST)")}</Btn>}
        {"table_count" in shop && shop.table_count > 0 && <Btn k="bookings" onClick={bookings}>{tr("Reservations")}</Btn>}
        <Btn k="menu" onClick={menu}>{tr("Menu")}</Btn>
      </div>
      {msg && <p role="status" style={{ margin: 0, fontWeight: 600, color: msg.ok ? "var(--green, #15803d)" : "var(--red, #b91c1c)" }}>{msg.text}</p>}
    </div>
  );
}
