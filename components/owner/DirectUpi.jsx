"use client";
import { useState } from "react";
import { supabaseBrowser } from "@/lib/supabaseBrowser";
import { cleanVpa, isVpa } from "@/lib/upiDirect";
import { useTr } from "@/components/owner/OwnerShell";

// Settings → "Use my own UPI ID": customers pay straight to the shop's UPI ID (no Cashfree, no fees, money comes
// instantly). Staff confirm each payment on the kitchen screen. Owner only.
export default function DirectUpi({ shop, onChange }) {
  const tr = useTr();
  const [vpa, setVpa] = useState(shop.upi_vpa || "");
  const [payee, setPayee] = useState(shop.upi_payee || shop.name || "");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState(null);
  const on = shop.upi_direct === true;
  if (shop.upi_direct === undefined) return null; // database update 062 not run yet

  const save = async (turnOn) => {
    const v = cleanVpa(vpa);
    if (turnOn && !isVpa(v)) return setMsg({ ok: false, text: tr("That doesn't look like a UPI ID. It looks like name@bank, e.g. ravitea@ybl.") });
    if (turnOn && !confirm(tr("Customers will pay straight to {vpa}. Staff must tap UPI received on each order before handing over. Turn on?", { vpa: v }))) return;
    setBusy(true); setMsg(null);
    try {
      const { data } = await supabaseBrowser().auth.getSession();
      const res = await fetch(`/api/shops/${shop.id}/upi-direct`, {
        method: "POST", headers: { Authorization: `Bearer ${data.session?.access_token || ""}`, "Content-Type": "application/json" },
        body: JSON.stringify({ on: turnOn, vpa: v, payee }),
      });
      const j = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(j.error || "Could not save. Please try again.");
      setMsg({ ok: true, text: turnOn ? tr("On. Customers now pay straight to {vpa}.", { vpa: v }) : tr("Off. Customers pay the usual way again.") });
      onChange?.();
    } catch (e) { setMsg({ ok: false, text: e.message }); }
    setBusy(false);
  };

  return (
    <section className="card own-upi" id="own-upi">
      <h3 style={{ margin: 0 }}>📲 {tr("Use my own UPI ID")}</h3>
      <p className="muted" style={{ margin: 0, fontSize: 14 }}>
        {tr("No Cashfree needed. Customers pay straight to your UPI ID (the one on your PhonePe / GPay / Paytm QR). Money reaches your bank instantly, no fees.")}
      </p>
      <ul className="own-upi-how">
        <li>{tr("The customer's UPI app opens with your UPI ID, the amount and a note like \"Paytoken 4821\".")}</li>
        <li>{tr("The customer gets the token straight away. The kitchen starts at once.")}</li>
        <li>{tr("The order shows \"💳 UPI to check\". When your soundbox or UPI app shows the money, tap UPI received, then hand over (like a cash order).")}</li>
        <li>{tr("Not ticked within 30 minutes? The token is cancelled by itself.")}</li>
      </ul>
      <label className="own-upi-field"><span>{tr("Your UPI ID")}</span>
        <input value={vpa} onChange={(e) => setVpa(e.target.value.replace(/\s+/g, "").toLowerCase().slice(0, 80))} placeholder="ravitea@ybl" autoCapitalize="none" autoCorrect="off" spellCheck={false} inputMode="email" />
      </label>
      <label className="own-upi-field"><span>{tr("Name shown in the customer's UPI app")}</span>
        <input value={payee} onChange={(e) => setPayee(e.target.value.slice(0, 60))} placeholder={shop.name} />
      </label>
      <p className="own-upi-tip">💡 {tr("Use a business UPI ID (PhonePe Business, GPay for Business or Paytm for Business). Some apps block payments to personal UPI IDs from a link.")}</p>
      <div className="row">
        {!on && <button className="btn btn-red" onClick={() => save(true)} disabled={busy}>{busy ? tr("Saving…") : tr("Turn on")}</button>}
        {on && <button className="btn btn-red" onClick={() => save(true)} disabled={busy}>{busy ? tr("Saving…") : tr("Save")}</button>}
        {on && <button className="btn-soft" onClick={() => save(false)} disabled={busy}>{tr("Turn off")}</button>}
      </div>
      {on && <p className="okmsg" style={{ margin: 0 }}>✓ {tr("On. Customers pay straight to {vpa}.", { vpa: shop.upi_vpa })}</p>}
      {msg && <p role="status" className={msg.ok ? "okmsg" : "err"} style={{ margin: 0 }}>{msg.text}</p>}
    </section>
  );
}
