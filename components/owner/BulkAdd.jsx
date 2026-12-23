"use client";
import { useState } from "react";
import { useTr } from "@/components/owner/OwnerShell";
import { supabaseBrowser } from "@/lib/supabaseBrowser";
import { guessCategory } from "@/lib/guessCategory";

// Add many items at once: one per line, "Name, Price, Category" (category optional). Works with a list copied from Excel/WhatsApp.
export function parseBulk(text, fallbackCat = "Menu", cats = []) {
  const out = [], bad = [];
  for (const raw of String(text).split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) continue;
    const parts = line.split(/\t|,|\s[-–]\s|\s₹/).map((x) => x.replace(/[₹]/g, "").trim()).filter(Boolean);
    const priceIdx = parts.findIndex((p, i) => i > 0 && /^\d{1,5}$/.test(p));
    if (priceIdx < 1) { bad.push(line); continue; }
    const name = parts.slice(0, priceIdx).join(" ").slice(0, 60);
    const category = (parts[priceIdx + 1] || guessCategory(name, cats) || fallbackCat).slice(0, 40); // no category typed: guess it
    out.push({ name, price: Number(parts[priceIdx]), category });
  }
  return { out: out.slice(0, 200), bad };
}

export default function BulkAdd({ shop, sortFrom = 0, cats = [], onDone }) {
  const tr = useTr();
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const { out, bad } = parseBulk(text, "Menu", cats);
  const save = async () => {
    if (!out.length) return;
    setBusy(true); setMsg("");
    const { error } = await supabaseBrowser().from("menu_items").insert(out.map((x, i) => ({
      shop_id: shop.id, name: x.name, price: x.price, category: x.category, sort_order: sortFrom + i,
    })));
    setBusy(false);
    if (error) return setMsg(tr("Could not save. Please try again."));
    setMsg(tr("✓ Added {n} items.", { n: out.length })); setText(""); onDone?.();
  };
  if (!open) return <button type="button" className="btn-soft" onClick={() => setOpen(true)}>📋 {tr("Add many items at once")}</button>;
  return (
    <div className="card" style={{ display: "grid", gap: 8 }}>
      <strong>📋 {tr("Add many items at once")}</strong>
      <span className="muted" style={{ fontSize: 14 }}>{tr("One item per line: Name, Price (Category is optional: we guess it). You can paste from Excel or WhatsApp.")}</span>
      <textarea rows={8} value={text} onChange={(e) => setText(e.target.value)} placeholder={"Ginger tea, 15\nFilter coffee, 20\nSamosa, 15, Snacks"} style={{ width: "100%", fontFamily: "inherit", fontSize: 15 }} />
      {out.length > 0 && <span style={{ fontSize: 13 }}>{out.slice(0, 6).map((x) => `${x.name} → ${x.category}`).join(" · ")}{out.length > 6 ? " …" : ""}</span>}
      {text.trim() && <span className="muted" style={{ fontSize: 13 }}>{tr("{n} items ready", { n: out.length })}{bad.length ? ` · ${tr("{n} lines skipped (no price): {l}", { n: bad.length, l: bad.slice(0, 3).join(" | ") })}` : ""}</span>}
      <div className="row" style={{ gap: 8 }}>
        <button type="button" className="btn-soft" onClick={() => { setOpen(false); setText(""); setMsg(""); }}>{tr("Cancel")}</button>
        <button type="button" className="btn btn-red" disabled={busy || !out.length} onClick={save}>{busy ? tr("Saving…") : tr("Add {n} items", { n: out.length })}</button>
      </div>
      {msg && <p role="status" className="muted" style={{ margin: 0 }}>{msg}</p>}
    </div>
  );
}
