"use client";
import { useState } from "react";
import { useTr } from "@/components/owner/OwnerShell";
import { supabaseBrowser } from "@/lib/supabaseBrowser";
import { igHandle } from "@/lib/site";

// Owner Settings: the shop's Instagram, shown on the QR poster and the menu page to get followers.
export default function ShopInstagram({ shop, onChange }) {
  const tr = useTr();
  const [v, setV] = useState(shop.instagram ? `@${shop.instagram}` : "");
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);
  if (!("instagram" in shop)) return null; // database update 039 not run yet
  const save = async (e) => {
    e.preventDefault();
    const h = v.trim() ? igHandle(v) : "";
    if (v.trim() && !h) return setMsg(tr("That doesn't look like an Instagram name. Example: @ravi.tea"));
    setBusy(true);
    const { error } = await supabaseBrowser().from("shops").update({ instagram: h }).eq("id", shop.id);
    setBusy(false);
    setMsg(error ? tr("Could not save. Please try again.") : h ? tr("Saved. Print your QR poster again to show @{h}.", { h }) : tr("Removed."));
    if (!error) { setV(h ? `@${h}` : ""); onChange?.(); }
  };
  return (
    <form className="card" onSubmit={save} style={{ display: "grid", gap: 10 }}>
      <strong>📷 {tr("Your shop's Instagram")}</strong>
      <span className="muted" style={{ fontSize: 14 }}>{tr("Shown on your QR poster and menu page, so customers can follow you.")}</span>
      <div className="row" style={{ gap: 8 }}>
        <input value={v} onChange={(e) => setV(e.target.value)} placeholder="@ravi.tea" aria-label={tr("Instagram name")} maxLength={80} autoCapitalize="none" spellCheck={false} style={{ flex: "1 1 200px" }} />
        <button className="btn btn-red" disabled={busy}>{busy ? tr("Saving…") : tr("Save")}</button>
      </div>
      {msg && <p role="status" className="muted" style={{ margin: 0 }}>{msg}</p>}
    </form>
  );
}
