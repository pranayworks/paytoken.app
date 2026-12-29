"use client";
import { useState } from "react";
import { supabaseBrowser } from "@/lib/supabaseBrowser";
import { hasFeature } from "@/lib/features";
import Locked, { YourPlan } from "@/components/owner/Locked";
import { useTr } from "@/components/owner/OwnerShell";

// Owner settings: the cart suggestion and the Google review link.
export default function GrowthSettings({ shop, items, onChange }) {
  const tr = useTr();
  const [url, setUrl] = useState(shop.google_review_url || "");
  const [msg, setMsg] = useState("");
  const [waPhone, setWaPhone] = useState(shop.summary_phone || "");
  const choices = items.filter((i) => i.available && !i.counter_only && i.price > 0);

  const save = async (patch, okText) => {
    const { error } = await supabaseBrowser().from("shops").update(patch).eq("id", shop.id);
    setMsg(error ? (error.message.includes("google_review_url") ? "The review link must start with https://" : error.message.includes("wa_alerts") ? "Please ask Paytoken to run the latest database update (061)." : error.message) : okText);
    if (!error) onChange();
  };

  return (
    <div className="card" style={{ display: "grid", gap: 14 }}>
      <YourPlan shop={shop} />
      <label style={{ display: "flex", gap: 10, alignItems: "flex-start" }}>
        <input type="checkbox" checked={shop.allow_cash !== false} style={{ width: 22, height: 22, minHeight: 0, marginTop: 2 }}
          onChange={(e) => save({ allow_cash: e.target.checked }, e.target.checked ? "Cash orders turned on." : "Cash orders turned off. Customers must pay by UPI.")} />
        <span style={{ display: "grid", gap: 2 }}>
          <strong>{tr("Allow \"Pay cash at counter\"")}</strong>
          <span className="muted" style={{ fontSize: 14 }}>
            {tr("Customers get a token now and pay cash when they collect. Staff must tap \"Cash received\" before they can hand over.")}
          </span>
        </span>
      </label>
      <label style={{ display: "grid", gap: 4 }}>
        <strong>{tr("Cart suggestion")}</strong>
        <span className="muted" style={{ fontSize: 14 }}>{tr("Shown in every cart before paying, e.g. \"Add Osmania biscuit for ₹10?\"")}</span>
        <select value={shop.upsell_item_id || ""} onChange={(e) => save({ upsell_item_id: e.target.value || null }, "Cart suggestion saved.")}>
          <option value="">{tr("Automatic (cheapest snack)")}</option>
          {choices.map((i) => <option key={i.id} value={i.id}>{i.name} · ₹{i.price}</option>)}
        </select>
      </label>
      <form onSubmit={(e) => { e.preventDefault(); save({ google_review_url: url.trim() || null }, "Google review link saved."); }} style={{ display: "grid", gap: 4 }}>
        <strong>{tr("Google review link")}</strong>
        <span className="muted" style={{ fontSize: 14 }}>
          {tr("Happy customers (👍) are asked to rate you here. Get it from Google Maps → your shop → \"Ask for reviews\" / Share review form.")}
        </span>
        <div className="row">
          <input type="url" value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://g.page/r/…/review" style={{ flex: "1 1 240px" }} />
          <button className="btn-red">{tr("Save")}</button>
        </div>
      </form>
      {!hasFeature(shop, "wa_summary") ? <Locked shop={shop} feature="wa_summary" /> : (
      <form style={{ display: "grid", gap: 6 }} onSubmit={(e) => {
        e.preventDefault();
        if (waPhone && !/^[6-9]\d{9}$/.test(waPhone)) return setMsg("Enter a 10-digit WhatsApp number.");
        save({ summary_phone: waPhone, summary_enabled: !!waPhone }, waPhone ? "Daily summary turned on. Settings saved." : "Daily summary turned off. Settings saved.");
      }}>
        <strong>📲 {tr("Daily sales summary on WhatsApp")}</strong>
        <span className="muted" style={{ fontSize: 14 }}>{tr("Every night at about 11 pm: today's money, orders, top item, busiest hour and how it compares with yesterday.")}</span>
        <div className="row">
          <input type="tel" inputMode="numeric" placeholder="WhatsApp number, e.g. 9876543210" value={waPhone} style={{ flex: "1 1 220px" }}
            onChange={(e) => setWaPhone(e.target.value.replace(/\D/g, "").slice(0, 10))} aria-label="WhatsApp number for daily summary" />
          <button className="btn-red">{waPhone ? tr("Turn on") : tr("Turn off")}</button>
        </div>
        {shop.summary_enabled && <span className="okmsg" style={{ fontSize: 14 }}>✓ On, sending to {shop.summary_phone}</span>}
      </form>
      )}
      {hasFeature(shop, "wa_summary") && (
        <label style={{ display: "flex", gap: 10, alignItems: "flex-start" }}>
          <input type="checkbox" checked={!!shop.wa_alerts} style={{ width: 22, height: 22, minHeight: 0, marginTop: 2 }}
            onChange={(e) => {
              if (e.target.checked && !/^[6-9]\d{9}$/.test(shop.summary_phone || shop.owner_phone || "")) return setMsg(tr("Add your WhatsApp number above first."));
              save({ wa_alerts: e.target.checked }, e.target.checked ? "WhatsApp alerts turned on. Settings saved." : "WhatsApp alerts turned off. Settings saved.");
            }} />
          <span style={{ display: "grid", gap: 2 }}>
            <strong>🔔 {tr("WhatsApp alerts")}</strong>
            <span className="muted" style={{ fontSize: 14 }}>
              {tr("A WhatsApp message when stock runs low or finishes, when a customer asks for wallet money back, and if QR orders get paused for an unpaid plan.")}
            </span>
            {shop.wa_alerts && <span className="okmsg" style={{ fontSize: 14 }}>{tr("✓ On, sending to {phone}", { phone: shop.summary_phone || shop.owner_phone })}</span>}
          </span>
        </label>
      )}
      <label className="row" style={{ gap: 10, alignItems: "flex-start", flexWrap: "nowrap" }}>
        <input type="checkbox" checked={!!shop.show_on_website} style={{ minHeight: 24, width: 24, flex: "none" }}
          onChange={(e) => save({ show_on_website: e.target.checked }, e.target.checked ? "Your shop name will show on the Paytoken website. Settings saved." : "Hidden from the Paytoken website. Settings saved.")} />
        <span><strong>{tr("Show my shop on the Paytoken website")}</strong><br /><span className="muted" style={{ fontSize: 14 }}>{tr("Only your shop name appears, in the \"Shops collecting with Paytoken\" list. Turn off anytime.")}</span></span>
      </label>
      {msg && <p role="status" className={msg.endsWith("saved.") ? "okmsg" : "err"} style={{ margin: 0 }}>{msg}</p>}
    </div>
  );
}
