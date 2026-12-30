"use client";
import { useState } from "react";
import { Gift } from "lucide-react";
import { supabaseBrowser } from "@/lib/supabaseBrowser";
import { useTr } from "@/components/owner/OwnerShell";
import { pointsRules } from "@/lib/pointsMath";

// Settings → Reward points: customers earn points on every paid bill and get ₹ off later. The shop pays for
// the discount, so the owner picks the rate; the card shows how much that gives back.
export default function RewardPoints({ shop, onChange }) {
  const tr = useTr();
  const r0 = pointsRules(shop);
  const [f, setF] = useState({ per100: r0.per100, redeem: r0.redeem, value: r0.value, days: r0.days });
  const [on, setOn] = useState(r0.on);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState(null);
  if ((shop.role || "owner") !== "owner") return null;
  const ready = "points_on" in shop; // database update 070
  const spend = (f.redeem * 100) / Math.max(1, f.per100); // ₹ a customer spends to earn one reward
  const back = spend > 0 ? (f.value / spend) * 100 : 0;
  const save = async (patch, okText) => {
    setBusy(true); setMsg(null);
    const { error } = await supabaseBrowser().from("shops").update(patch).eq("id", shop.id);
    setBusy(false);
    if (error) return setMsg({ ok: false, text: tr(/column|schema/i.test(error.message) ? "This needs the latest database update. Ask Paytoken to run it." : /check/i.test(error.message) ? "Please check the numbers." : "Could not save. Please try again.") });
    setMsg({ ok: true, text: okText }); onChange?.();
  };
  const num = (k, min, max) => (e) => setF({ ...f, [k]: Math.max(min, Math.min(max, Math.round(Number(e.target.value) || 0))) });
  return (
    <section className="card shop-switches" id="points">
      <div className="sw-row" style={{ border: 0, padding: 0 }}>
        <div className="sw-text">
          <strong style={{ display: "flex", gap: 8, alignItems: "center", fontSize: 18 }}><Gift size={20} /> {tr("Reward points")}</strong>
          <span>{tr("Customers earn points on every paid bill (with their mobile number) and get money off later. Points work only at your shop. You pay for the discount.")}</span>
        </div>
        <button type="button" role="switch" aria-checked={on} aria-label={tr("Reward points")} className={`sw${on ? " on" : ""}`} disabled={!ready || busy}
          onClick={async () => { const v = !on; setOn(v); await save({ points_on: v }, v ? tr("Reward points: on") : tr("Reward points: off")); }}><span /></button>
      </div>
      {!ready && <p className="err" style={{ margin: 0 }}>{tr("This needs the latest database update. Ask Paytoken to run it.")}</p>}
      {ready && on && (
        <>
          <div className="pts-grid">
            <label>{tr("Points for every ₹100")}<input type="number" inputMode="numeric" min={1} max={1000} value={f.per100} onChange={num("per100", 1, 1000)} /></label>
            <label>{tr("Points for one reward")}<input type="number" inputMode="numeric" min={10} max={100000} value={f.redeem} onChange={num("redeem", 10, 100000)} /></label>
            <label>{tr("Reward (₹ off)")}<input type="number" inputMode="numeric" min={1} max={2000} value={f.value} onChange={num("value", 1, 2000)} /></label>
            <label>{tr("Points expire after (days)")}<input type="number" inputMode="numeric" min={7} max={730} value={f.days} onChange={num("days", 7, 730)} /></label>
          </div>
          <p className={`pts-preview${back > 5 ? " warn" : ""}`}>
            {tr("A ₹100 bill gives {p} points. {r} points = ₹{v} off. That is {b}% back to customers.", { p: f.per100, r: f.redeem, v: f.value, b: back.toFixed(1) })}
            {back > 5 && <><br />⚠️ {tr("More than 5% back can eat your profit. Most tea shops keep it at 1–3%.")}</>}
          </p>
          <button type="button" className="btn btn-red" disabled={busy} style={{ justifySelf: "start" }}
            onClick={() => save({ points_per_100: f.per100, points_redeem: f.redeem, points_value: f.value, points_days: f.days }, tr("Saved"))}>{tr("Save")}</button>
        </>
      )}
      {msg && <p role="status" className={msg.ok ? "okmsg" : "err"} style={{ margin: 0 }}>{msg.text}</p>}
    </section>
  );
}
