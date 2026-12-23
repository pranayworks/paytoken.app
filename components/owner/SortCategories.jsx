"use client";
import { useMemo, useState } from "react";
import { useTr } from "@/components/owner/OwnerShell";
import { supabaseBrowser } from "@/lib/supabaseBrowser";
import { guessCategory } from "@/lib/guessCategory";

const same = (a, b) => String(a || "").trim().toLowerCase().replace(/s$/, "") === String(b || "").trim().toLowerCase().replace(/s$/, "");

// "Sort into categories": looks at every item already on the menu, suggests the right section from its name,
// and moves the ticked ones in one go (e.g. "Ginger tea" from "Snacks" to "Tea").
export default function SortCategories({ items, cats, onDone }) {
  const tr = useTr();
  const [open, setOpen] = useState(false);
  const [off, setOff] = useState({}); // id → true = don't move
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  // Only into a section the shop already has (no surprise new sections), unless the item has none yet ("", "Menu", "Other").
  const moves = useMemo(() => (items || []).map((i) => ({ i, to: guessCategory(i.name, cats) }))
    .filter((m) => m.to && !same(m.to, m.i.category) && (cats.some((c) => same(c, m.to)) || /^(|menu|other|others|misc|items?)$/i.test(String(m.i.category || "").trim()))), [items, cats]);
  if (!moves.length && !msg) return null;
  const apply = async () => {
    const go = moves.filter((m) => !off[m.i.id]);
    if (!go.length) return;
    setBusy(true);
    const sb = supabaseBrowser();
    const res = await Promise.all(go.map((m) => sb.from("menu_items").update({ category: m.to }).eq("id", m.i.id)));
    setBusy(false);
    const bad = res.filter((r) => r.error).length;
    setMsg(bad ? tr("Moved {n}, {b} couldn't be saved.", { n: go.length - bad, b: bad }) : tr("✓ Moved {n} items into their categories.", { n: go.length }));
    setOpen(false); setOff({});
    onDone?.();
  };
  if (!open) return (
    <div className="row" style={{ gap: 8, alignItems: "center" }}>
      {moves.length > 0 && <button type="button" className="btn-soft" onClick={() => { setOpen(true); setMsg(""); }}>🗂️ {tr("Sort {n} items into categories", { n: moves.length })}</button>}
      {msg && <span className="muted" role="status" style={{ fontSize: 14 }}>{msg}</span>}
    </div>
  );
  return (
    <div className="card" style={{ display: "grid", gap: 8 }}>
      <strong>🗂️ {tr("Suggested categories")}</strong>
      <span className="muted" style={{ fontSize: 14 }}>{tr("Untick anything you want to keep where it is.")}</span>
      <div style={{ display: "grid", gap: 4, maxHeight: 320, overflow: "auto" }}>
        {moves.map((m) => (
          <label key={m.i.id} className="row" style={{ gap: 8, fontSize: 15, alignItems: "center" }}>
            <input type="checkbox" checked={!off[m.i.id]} onChange={() => setOff({ ...off, [m.i.id]: !off[m.i.id] })} style={{ width: 20, minHeight: 20 }} />
            <span><b>{m.i.name}</b> <span className="muted">{m.i.category || "—"} →</span> <b>{m.to}</b></span>
          </label>
        ))}
      </div>
      <div className="row" style={{ gap: 8 }}>
        <button type="button" className="btn-soft" onClick={() => setOpen(false)}>{tr("Cancel")}</button>
        <button type="button" className="btn btn-red" disabled={busy} onClick={apply}>{busy ? tr("Saving…") : tr("Move {n} items", { n: moves.filter((m) => !off[m.i.id]).length })}</button>
      </div>
    </div>
  );
}
