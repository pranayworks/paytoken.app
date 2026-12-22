"use client";
import { useState } from "react";
import { useTr } from "@/components/owner/OwnerShell";
import { supabaseBrowser } from "@/lib/supabaseBrowser";

const EVERY = [0, 5, 6, 7, 8, 9, 10, 12, 15, 20];

// Owner Settings: rewards for regulars. "Every Nth order, one item free", counted by the customer's mobile number.
export default function LoyaltySettings({ shop, onChange }) {
  const tr = useTr();
  const [every, setEvery] = useState(Number(shop.loyalty_every || 0));
  const [cap, setCap] = useState(String(shop.loyalty_cap || ""));
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);
  if (!("loyalty_every" in shop)) return null; // database update 042 not run yet
  const save = async (e) => {
    e.preventDefault();
    const c = Math.min(1000, Math.max(0, parseInt(cap, 10) || 0));
    setBusy(true);
    const { error } = await supabaseBrowser().from("shops").update({ loyalty_every: every, loyalty_cap: c }).eq("id", shop.id);
    setBusy(false);
    setMsg(error ? tr("Could not save. Please try again.") : every ? tr("Saved. Customers now see their rewards in the cart.") : tr("Rewards turned off."));
    if (!error) onChange?.();
  };
  return (
    <form className="card" onSubmit={save} style={{ display: "grid", gap: 10 }}>
      <strong>🎁 {tr("Rewards for regular customers")}</strong>
      <span className="muted" style={{ fontSize: 14 }}>{tr("Every Nth order from the same mobile number gets one item free (the cheapest item in that order). No app, no cards.")}</span>
      <div className="row" style={{ gap: 10, alignItems: "flex-end" }}>
        <label style={{ fontSize: 14 }}>{tr("Free item on every")}
          <select value={every} onChange={(e) => setEvery(Number(e.target.value))} style={{ display: "block", marginTop: 4 }}>
            {EVERY.map((n) => <option key={n} value={n}>{n ? tr("{n}th order", { n }) : tr("Off")}</option>)}
          </select>
        </label>
        <label style={{ fontSize: 14 }}>{tr("Free item worth up to ₹ (blank = any)")}
          <input inputMode="numeric" value={cap} onChange={(e) => setCap(e.target.value.replace(/\D/g, "").slice(0, 4))} placeholder="20" disabled={!every} style={{ display: "block", marginTop: 4, width: 120 }} />
        </label>
        <button className="btn btn-red" disabled={busy}>{busy ? tr("Saving…") : tr("Save")}</button>
      </div>
      {msg && <p role="status" className="muted" style={{ margin: 0 }}>{msg}</p>}
    </form>
  );
}
