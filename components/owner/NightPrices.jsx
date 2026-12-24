"use client";
import { useEffect, useState } from "react";
import { useTr } from "@/components/owner/OwnerShell";
import { supabaseBrowser } from "@/lib/supabaseBrowser";
import { cleanNight } from "@/lib/nightPrice";

// Owner Settings: optional night prices. Off by default; the owner picks the hours, the increase and which items.
export default function NightPrices({ shop, onChange }) {
  const tr = useTr();
  const saved = cleanNight(shop.night_price) || { on: false, from: "00:00", to: "05:00", mode: "rs", value: 5, cats: [] };
  const [f, setF] = useState(saved);
  const [cats, setCats] = useState([]);
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    supabaseBrowser().from("menu_items").select("category").eq("shop_id", shop.id)
      .then(({ data }) => setCats([...new Set((data || []).map((d) => (d.category || "").trim()).filter(Boolean))].sort()));
  }, [shop.id]);
  if (!("night_price" in shop)) return null; // database update 046 not run yet
  const save = async (e) => {
    e.preventDefault();
    const clean = cleanNight({ ...f, value: Number(f.value) });
    if (f.on && !clean) return setMsg(tr("Check the times (start and end must differ) and the amount (₹1–500 or 1–100%)."));
    setBusy(true);
    const { error } = await supabaseBrowser().from("shops").update({ night_price: clean ? { ...clean, on: f.on } : null }).eq("id", shop.id);
    setBusy(false);
    setMsg(error ? tr("Could not save. Please try again.") : f.on ? tr("Saved. Night prices apply from {a} to {b}; customers see a note on the menu.", { a: f.from, b: f.to }) : tr("Night prices are off."));
    if (!error) onChange?.();
  };
  const toggleCat = (c) => setF({ ...f, cats: f.cats.includes(c) ? f.cats.filter((x) => x !== c) : [...f.cats, c] });
  return (
    <form className="card" onSubmit={save} style={{ display: "grid", gap: 10 }}>
      <strong>🌙 {tr("Night prices (optional)")}</strong>
      <span className="muted" style={{ fontSize: 14 }}>{tr("Charge a little more late at night. Customers see the new price and a note on the menu before they pay.")}</span>
      <label className="row" style={{ gap: 8, alignItems: "center" }}>
        <input type="checkbox" checked={f.on} onChange={(e) => setF({ ...f, on: e.target.checked })} style={{ width: 22, minHeight: 22 }} /> {tr("Turn on night prices")}
      </label>
      {f.on && (
        <>
          <div className="row" style={{ gap: 10, flexWrap: "wrap" }}>
            <label style={{ fontSize: 14 }}>{tr("From")}<input type="time" value={f.from} onChange={(e) => setF({ ...f, from: e.target.value })} style={{ display: "block" }} /></label>
            <label style={{ fontSize: 14 }}>{tr("To")}<input type="time" value={f.to} onChange={(e) => setF({ ...f, to: e.target.value })} style={{ display: "block" }} /></label>
            <label style={{ fontSize: 14 }}>{tr("Increase")}
              <span className="row" style={{ gap: 6 }}>
                <input inputMode="numeric" value={f.value} onChange={(e) => setF({ ...f, value: e.target.value.replace(/\D/g, "").slice(0, 3) })} style={{ width: 70 }} />
                <select value={f.mode} onChange={(e) => setF({ ...f, mode: e.target.value })}><option value="rs">₹ {tr("per item")}</option><option value="pct">%</option></select>
              </span>
            </label>
          </div>
          <div style={{ fontSize: 14 }}>
            {tr("Which items?")} <span className="muted">{f.cats.length ? "" : tr("(none ticked = every item)")}</span>
            <div className="row" style={{ gap: 6, flexWrap: "wrap", marginTop: 6 }}>
              {cats.map((c) => <label key={c} className={`chip${f.cats.includes(c) ? " on" : ""}`} style={{ cursor: "pointer" }}><input type="checkbox" checked={f.cats.includes(c)} onChange={() => toggleCat(c)} style={{ marginRight: 6 }} />{c}</label>)}
            </div>
          </div>
          <span className="muted" style={{ fontSize: 13 }}>{tr("Example: Tea ₹12 becomes {p} at night.", { p: f.mode === "pct" ? `₹${Math.round(12 * (1 + (Number(f.value) || 0) / 100))}` : `₹${12 + (Number(f.value) || 0)}` })}</span>
        </>
      )}
      <button className="btn btn-red" disabled={busy} style={{ justifySelf: "start" }}>{busy ? tr("Saving…") : tr("Save")}</button>
      {msg && <p role="status" className="muted" style={{ margin: 0 }}>{msg}</p>}
    </form>
  );
}
