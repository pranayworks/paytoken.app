"use client";
import { useRef, useState } from "react";
import { supabaseBrowser } from "@/lib/supabaseBrowser";
import { useTr } from "@/components/owner/OwnerShell";
import ImageCropper from "@/components/owner/ImageCropper";

// Settings → Shop photo: a photo of the shop or its best item, shown at the top of the customer menu
// (above the shop name, never behind the text).
export default function ShopPhoto({ shop, onChange }) {
  const tr = useTr();
  const input = useRef(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState(null);
  const [picked, setPicked] = useState(null); // the photo being cropped
  const call = async (method, body) => {
    const { data } = await supabaseBrowser().auth.getSession();
    const r = await fetch(`/api/shops/${shop.id}/cover`, { method, body, headers: { Authorization: `Bearer ${data.session?.access_token || ""}`, ...(body ? { "Content-Type": "image/jpeg" } : {}) } });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(j.error || "Could not save the photo. Please try again.");
  };
  const pick = (e) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (file) { setMsg(null); setPicked(file); }
  };
  const upload = async (blob) => {
    setBusy(true); setMsg(null);
    try {
      await call("POST", blob);
      setPicked(null);
      setMsg({ ok: true, text: tr("Saved. Customers see this photo at the top of your menu.") });
      onChange?.();
    } catch (x) { setMsg({ ok: false, text: tr(x.message) }); }
    setBusy(false);
  };
  const remove = async () => {
    if (!window.confirm(tr("Remove the shop photo?"))) return;
    setBusy(true); setMsg(null);
    try { await call("DELETE"); setMsg({ ok: true, text: tr("Removed.") }); onChange?.(); } catch (x) { setMsg({ ok: false, text: tr(x.message) }); }
    setBusy(false);
  };
  return (
    <div className="card shop-photo-card">
      <strong>📸 {tr("Shop photo")}</strong>
      <p className="ad-muted" style={{ margin: 0, fontSize: 14 }}>{tr("A photo of your shop or your best item. It shows at the top of your customer menu. A wide photo looks best.")}</p>
      {shop.cover_url ? <img src={shop.cover_url} alt={tr("Shop photo")} className="shop-photo-preview" /> : <div className="shop-photo-empty">{tr("No photo yet")}</div>}
      <input ref={input} type="file" accept="image/*" hidden onChange={pick} />
      <div className="row" style={{ gap: 8 }}>
        <button type="button" className="btn-red" disabled={busy} onClick={() => input.current?.click()}>{busy ? tr("Saving…") : shop.cover_url ? tr("Change photo") : tr("Add photo")}</button>
        {shop.cover_url && <button type="button" className="btn-soft" disabled={busy} onClick={remove}>{tr("Remove")}</button>}
      </div>
      {msg && <p className={msg.ok ? "okmsg" : "err"} role="status" style={{ margin: 0 }}>{msg.text}</p>}
      {picked && <ImageCropper file={picked} aspect={16 / 7} outWidth={1600} title={tr("Shop photo")} busy={busy} onDone={upload} onCancel={() => setPicked(null)} />}
    </div>
  );
}
