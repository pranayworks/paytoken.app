"use client";
import { useState } from "react";
import { supabaseBrowser } from "@/lib/supabaseBrowser";
import { hasFeature } from "@/lib/features";
import { useTr } from "@/components/owner/OwnerShell";

// Settings → "All switches": every extra on one screen, in groups, each a big on/off switch.
// A switch only shows if the database has it (older shops) and the plan includes it (others show 🔒).
const GROUPS = [
  { title: "Taking orders", items: [
    { key: "accepting_orders", label: "QR ordering", help: "Customers can order and pay from the QR." },
    { key: "upi_paused", invert: true, label: "UPI payments", help: "Off = cash at the counter only, for now.", via: "pause" },
    { key: "allow_cash", label: "\"Pay cash at counter\"", help: "Customers get a token now and pay cash when they collect." },
    { key: "delivery_on", label: "Swiggy / Zomato orders", help: "Buttons on Live orders to add delivery-app orders to the kitchen screen." },
    { key: "ready_step", label: "\"Ready\" step", help: "Off for canteens where food is already made: a paid order is ready to collect at once, and Live orders shows only \"Handed over\"." },
  ] },
  { title: "For customers", items: [
    { key: "show_wait", label: "Wait time on the menu", help: "Shows \"about 6 min wait\" so customers know before ordering." },
    { key: "tips_on", label: "Tips", help: "Customers can add ₹5, ₹10 or ₹20 for your staff when they pay." },
    { key: "comeback_off", number: { min: 1, max: 100, on: 5, unit: "₹ off" }, label: "Comeback offer", help: "A regular who hasn't come for a while gets money off when they order with their number." },
    { key: "show_diet_filter", label: "Veg / non-veg filter", help: "Filter buttons on the menu." },
    { key: "show_cat_filter", label: "Category filter", help: "Category buttons on the menu." },
    { key: "bookings_on", label: "Table bookings", help: "Customers can book a table from the menu.", feature: "tables" },
    { key: "show_on_website", label: "Show my shop on Paytoken's website", help: "Only your shop name, in the shops list." },
  ] },
  { title: "Alerts for you", items: [
    { key: "busy_alert", number: { min: 3, max: 200, on: 10, unit: "orders waiting" }, label: "Rush alert", help: "A red banner on Live orders when this many orders are waiting." },
    { key: "wa_alerts", label: "WhatsApp alerts", help: "Low stock, wallet money-back requests, plan paused, unhappy customers.", feature: "wa_summary", needsPhone: true },
  ] },
];

export default function ShopSwitches({ shop, onChange }) {
  const tr = useTr();
  const [busy, setBusy] = useState("");
  const [msg, setMsg] = useState(null);
  const [nums, setNums] = useState({});
  if ((shop.role || "owner") !== "owner") return null;

  const isOn = (it) => (it.number ? Number(shop[it.key]) > 0 : it.invert ? shop[it.key] !== true : shop[it.key] === true);
  const write = async (it, value) => {
    setBusy(it.key); setMsg(null);
    try {
      if (it.via === "pause") {
        const { data } = await supabaseBrowser().auth.getSession();
        const r = await fetch(`/api/shops/${shop.id}/pause`, { method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${data.session?.access_token || ""}` }, body: JSON.stringify({ upi: value }) });
        const j = await r.json().catch(() => ({}));
        if (!r.ok) throw new Error(j.error || "Could not save. Please try again.");
      } else {
        const col = it.number ? (value ? Math.max(it.number.min, Math.min(it.number.max, Number(nums[it.key]) || Number(shop[it.key]) || it.number.on)) : 0) : value;
        const { error } = await supabaseBrowser().from("shops").update({ [it.key]: col }).eq("id", shop.id);
        if (error) throw new Error(/column|schema/i.test(error.message) ? "This switch needs the latest database update. Ask Paytoken to run it." : error.message);
      }
      setMsg({ ok: true, text: `${tr(it.label)}: ${value ? tr("on") : tr("off")}` });
      onChange?.();
    } catch (e) { setMsg({ ok: false, text: tr(e.message) }); }
    setBusy("");
  };

  return (
    <section className="card shop-switches" id="switches">
      <h3 style={{ margin: 0 }}>⚡ {tr("All switches")}</h3>
      <p className="muted" style={{ margin: 0, fontSize: 14 }}>{tr("Turn extras on or off here. Details for each are further down this page.")}</p>
      {GROUPS.map((g) => {
        const items = g.items.filter((it) => it.key in shop);
        if (!items.length) return null;
        return (
          <div key={g.title} className="sw-group">
            <h4>{tr(g.title)}</h4>
            {items.map((it) => {
              const locked = it.feature && !hasFeature(shop, it.feature);
              const on = isOn(it);
              const noPhone = it.needsPhone && !/^[6-9]\d{9}$/.test(shop.summary_phone || shop.owner_phone || "");
              return (
                <div key={it.key} className={`sw-row${locked ? " locked" : ""}`}>
                  <div className="sw-text">
                    <strong>{tr(it.label)}{locked ? " 🔒" : ""}</strong>
                    <span>{locked ? tr("Not on your plan. Ask Paytoken to upgrade.") : noPhone && !on ? tr("Add your WhatsApp number in the daily summary below first.") : tr(it.help)}</span>
                    {it.number && on && !locked && (
                      <label className="sw-num">
                        <input type="number" inputMode="numeric" min={it.number.min} max={it.number.max} defaultValue={Number(shop[it.key])}
                          onChange={(e) => setNums((n) => ({ ...n, [it.key]: e.target.value }))} onBlur={() => nums[it.key] !== undefined && Number(nums[it.key]) !== Number(shop[it.key]) && write(it, true)} />
                        <span>{tr(it.number.unit)}</span>
                      </label>
                    )}
                    {it.key === "comeback_off" && on && "comeback_days" in shop && (
                      <label className="sw-num">
                        <span>{tr("if away for")}</span>
                        <select value={shop.comeback_days || 14} onChange={async (e) => { await supabaseBrowser().from("shops").update({ comeback_days: Number(e.target.value) }).eq("id", shop.id); onChange?.(); }}>
                          {[7, 14, 21, 30, 45, 60].map((d) => <option key={d} value={d}>{d} {tr("days")}</option>)}
                        </select>
                      </label>
                    )}
                  </div>
                  <button type="button" role="switch" aria-checked={on} aria-label={tr(it.label)} className={`sw${on ? " on" : ""}`}
                    disabled={locked || busy === it.key || (noPhone && !on)} onClick={() => write(it, !on)}>
                    <span />
                  </button>
                </div>
              );
            })}
          </div>
        );
      })}
      {msg && <p role="status" className={msg.ok ? "okmsg" : "err"} style={{ margin: 0 }}>{msg.text}</p>}
    </section>
  );
}
