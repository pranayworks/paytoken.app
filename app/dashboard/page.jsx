"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { supabaseBrowser } from "@/lib/supabaseBrowser";
import { BUSINESS_TYPES, typeLabel } from "@/lib/businessTypes";
import { useOwner } from "@/components/owner/useOwner";
import Branches from "@/components/owner/Branches";

export default function Dashboard() {
  const me = useOwner();
  const [shops, setShops] = useState(null);

  useEffect(() => {
    supabaseBrowser().from("shops").select("id, owner_id, name, area, payment_mode, business_type, suspended").order("created_at").then(({ data }) => setShops((data || []).filter((s) => !(s.name === "Deleted shop" && s.suspended))));
  }, []);

  return (
    <div style={{ display: "grid", gap: 24 }}>
      <div>
        <h1 style={{ fontSize: 32 }}>Your shops</h1>
        <p className="muted">Each shop gets its own menu, QR code and KOT screen.</p>
      </div>
      <Branches />
      {shops === null ? <p className="muted">Loading…</p> : shops.length === 0 ? (
        <p className="card muted">No shop is linked to this login yet. Please message us on WhatsApp and we'll link your shop.</p>
      ) : (
        <div className="grid">
          {shops.map((s) => (
            <Link key={s.id} href={me && s.owner_id === me.id ? `/dashboard/${s.id}` : `/dashboard/${s.id}/kot`} className="card" style={{ textDecoration: "none" }}>
              <div style={{ fontWeight: 800, fontSize: 19 }}>{s.name}</div>
              <div className="muted" style={{ fontSize: 14 }}>{BUSINESS_TYPES[s.business_type]?.icon} {typeLabel(s.business_type)}{s.suspended ? " · ⏸️ Paused" : ""}</div>
              <div className="muted" style={{ fontSize: 14 }}>{s.area || "—"} · {s.payment_mode === "test" ? "Test payments" : s.payment_mode === "cashfree" ? "Live Cashfree payments" : "Live PhonePe payments"}</div>
            </Link>
          ))}
        </div>
      )}
      <p className="muted" style={{ fontSize: 14 }}>
        Need another shop or branch? <a href={`https://wa.me/918074935169?text=${encodeURIComponent("Hi Paytoken! I'd like to add another shop to my account.")}`}>Message us on WhatsApp</a> and we&apos;ll set it up with its plan.
      </p>
    </div>
  );
}
