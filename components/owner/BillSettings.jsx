"use client";
import { useState } from "react";
import { supabaseBrowser } from "@/lib/supabaseBrowser";
import { useTr } from "@/components/owner/OwnerShell";

const GSTIN = /^[0-9]{2}[A-Z0-9]{13}$/;

// What prints on the customer's bill: restaurant name, address, phone, GSTIN and GST rate.
export default function BillSettings({ shop, onChange }) {
  const tr = useTr();
  const [f, setF] = useState({
    bill_name: shop.bill_name || "", bill_address: shop.bill_address || "", bill_phone: shop.bill_phone || "",
    gstin: shop.gstin || "", gst_percent: String(shop.gst_percent ?? 0), prices_include_gst: shop.prices_include_gst !== false, bill_footer: shop.bill_footer || "",
  });
  const [msg, setMsg] = useState(null);
  const [busy, setBusy] = useState(false);
  const missing = shop.gst_percent === undefined;

  const save = async (e) => {
    e.preventDefault();
    const gstin = f.gstin.trim().toUpperCase();
    if (gstin && !GSTIN.test(gstin)) return setMsg({ ok: false, text: "GSTIN should be 15 letters and numbers, like 36ABCDE1234F1Z5. Or leave it blank." });
    if (Number(f.gst_percent) > 0 && !gstin) return setMsg({ ok: false, text: "Add your GSTIN to charge GST, or set GST to None." });
    setBusy(true);
    const { error } = await supabaseBrowser().from("shops").update({
      bill_name: f.bill_name.trim(), bill_address: f.bill_address.trim(), bill_phone: f.bill_phone.trim(), gstin,
      gst_percent: Number(f.gst_percent), prices_include_gst: f.prices_include_gst, bill_footer: f.bill_footer.trim(),
    }).eq("id", shop.id);
    setBusy(false);
    if (error) return setMsg({ ok: false, text: tr("Could not save. Please check the details.") });
    setMsg({ ok: true, text: tr("Bill details saved. New bills use them straight away.") });
    onChange?.();
  };

  if (missing) return <div className="card ad-muted">Bill and GST details need the latest database update (022).</div>;
  return (
    <form className="card res-form" onSubmit={save}>
      <h3 style={{ margin: 0 }}>{tr("Bill & GST")}</h3>
      <label>{tr("Name on bill")}<input maxLength={80} value={f.bill_name} onChange={(e) => setF({ ...f, bill_name: e.target.value })} placeholder={shop.name} /></label>
      <label>{tr("Phone on bill")}<input maxLength={20} value={f.bill_phone} onChange={(e) => setF({ ...f, bill_phone: e.target.value })} placeholder={shop.owner_phone || "040 1234 5678"} /></label>
      <label className="wide">{tr("Address")}<input maxLength={200} value={f.bill_address} onChange={(e) => setF({ ...f, bill_address: e.target.value })} placeholder="Shop no, street, area, city, PIN" /></label>
      <label>GSTIN<input maxLength={15} value={f.gstin} onChange={(e) => setF({ ...f, gstin: e.target.value.toUpperCase() })} placeholder="36ABCDE1234F1Z5" /></label>
      <label style={{ gridColumn: "span 2" }}>{tr("GST rate")}<select value={f.gst_percent} onChange={(e) => setF({ ...f, gst_percent: e.target.value })}>
        <option value="0">{tr("None (not registered)")}</option>
        <option value="5">{tr("5% (restaurants: 2.5% CGST + 2.5% SGST)")}</option>
        <option value="12">12%</option>
        <option value="18">18%</option>
      </select></label>
      <label className="check wide" style={{ display: "flex", alignItems: "center", gap: 8 }}>
        <input type="checkbox" checked={f.prices_include_gst} onChange={(e) => setF({ ...f, prices_include_gst: e.target.checked })} style={{ width: 18, minHeight: 18 }} />
        {tr("Menu prices already include GST (the bill shows the GST inside the price)")}
      </label>
      <p className="wide ad-muted" style={{ margin: 0, fontSize: 12 }}>{tr("QR counter orders: the price the customer pays always includes GST, and their bill shows the CGST and SGST inside it. The setting above is for dine-in table bills.")}</p>
      <label className="wide">{tr("Message at the bottom")}<input maxLength={120} value={f.bill_footer} onChange={(e) => setF({ ...f, bill_footer: e.target.value })} placeholder="Thank you! Visit again." /></label>
      {msg && <p className={`wide ${msg.ok ? "okmsg" : "err"}`} style={{ margin: 0 }}>{msg.text}</p>}
      <div className="res-actions"><button className="ad-btn primary" disabled={busy}>{busy ? tr("Saving…") : tr("Save bill details")}</button></div>
      <p className="wide ad-muted" style={{ margin: 0, fontSize: 12 }}>{tr("Paytoken works out CGST and SGST for you. Please confirm your GST rate with your accountant.")}</p>
    </form>
  );
}
