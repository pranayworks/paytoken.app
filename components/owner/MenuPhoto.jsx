"use client";
import { useRef, useState } from "react";
import { supabaseBrowser } from "@/lib/supabaseBrowser";
import { shrinkImage } from "@/lib/shrinkImage";
import { thumbOf } from "@/lib/photoUrl";
import { useTr } from "@/components/owner/OwnerShell";
import ImageCropper from "@/components/owner/ImageCropper";

// The item's food photo in the menu editor: tap to add or change it (camera or gallery), or remove it.
export default function MenuPhoto({ shopId, item, onChanged }) {
  const tr = useTr();
  const input = useRef(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [picked, setPicked] = useState(null);
  const call = async (method, body, extra = "") => {
    const { data } = await supabaseBrowser().auth.getSession();
    const r = await fetch(`/api/shops/${shopId}/menu-photo?item=${item.id}${extra}`, {
      method, body, headers: { Authorization: `Bearer ${data.session?.access_token || ""}`, ...(body ? { "Content-Type": "image/jpeg" } : {}) },
    });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(j.error || "Could not save the photo. Please try again.");
  };
  const pick = (e) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (file) { setErr(""); setPicked(file); }
  };
  const upload = async (cropped) => {
    setBusy(true); setErr("");
    try {
      const [big, small] = await Promise.all([shrinkImage(cropped, 800, 0.8), shrinkImage(cropped, 240, 0.72)]);
      await call("POST", big);
      await call("POST", small, "&thumb=1").catch(() => {}); // the list falls back to the big photo if this fails
      setPicked(null);
      onChanged?.();
    } catch (x) { setErr(x.message); }
    setBusy(false);
  };
  const remove = async () => {
    if (!window.confirm(`Remove the photo of ${item.name}?`)) return;
    setBusy(true); setErr("");
    try { await call("DELETE"); onChanged?.(); } catch (x) { setErr(x.message); }
    setBusy(false);
  };
  return (
    <div className="menu-photo">
      <button type="button" className={`menu-photo-btn${item.photo_url ? " has" : ""}`} onClick={() => input.current?.click()} disabled={busy}
        aria-label={item.photo_url ? `Change photo of ${item.name}` : `Add photo of ${item.name}`}>
        {item.photo_url ? <img src={thumbOf(item.photo_url)} alt="" loading="lazy" onError={(e) => { if (e.currentTarget.src !== item.photo_url) e.currentTarget.src = item.photo_url; }} /> : <span>{busy ? "…" : tr("+ Photo")}</span>}
        {busy && item.photo_url && <i className="menu-photo-busy">…</i>}
      </button>
      {item.photo_url && !busy && <button type="button" className="menu-photo-x" onClick={remove} aria-label={`Remove photo of ${item.name}`}>✕</button>}
      <input ref={input} type="file" accept="image/*" hidden onChange={pick} />
      {err && <span className="menu-photo-err" role="alert">{err}</span>}
      {picked && <ImageCropper file={picked} aspect={4 / 3} outWidth={1000} title={tr("Photo of {name}", { name: item.name })} busy={busy} onDone={upload} onCancel={() => setPicked(null)} />}
    </div>
  );
}
