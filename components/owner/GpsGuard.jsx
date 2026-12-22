"use client";
import { useState } from "react";
import GeoPicker from "@/components/GeoPicker";
import { useTr } from "@/components/owner/OwnerShell";
import { supabaseBrowser } from "@/lib/supabaseBrowser";

// Owner Settings: the GPS guard (QR orders only from phones at the shop).
export default function GpsGuard({ shop, onChange }) {
  const tr = useTr();
  const [geo, setGeo] = useState({ lat: shop.geo_lat ?? null, lng: shop.geo_lng ?? null, radius: shop.geo_radius_m || 100, on: !!shop.geo_guard });
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);
  if (!("geo_guard" in shop)) return null; // database update 038 not run yet
  const save = async () => {
    setBusy(true);
    const has = geo.lat !== null && geo.lng !== null;
    const { error } = await supabaseBrowser().from("shops").update({ geo_lat: geo.lat, geo_lng: geo.lng, geo_radius_m: geo.radius, geo_guard: !!geo.on && has }).eq("id", shop.id);
    setBusy(false);
    setMsg(error ? tr("Could not save. Please try again.") : geo.on && has ? tr("Saved. QR orders now work only at the shop.") : tr("Saved. The GPS guard is off."));
    if (!error) onChange?.();
  };
  return (
    <section className="card" style={{ display: "grid", gap: 10 }}>
      <GeoPicker value={geo} onChange={setGeo} tr={tr} />
      <div className="row" style={{ gap: 8, alignItems: "center" }}>
        <button type="button" className="btn btn-red" onClick={save} disabled={busy}>{busy ? tr("Saving…") : tr("Save GPS guard")}</button>
        {msg && <span role="status" className="muted">{msg}</span>}
      </div>
    </section>
  );
}
