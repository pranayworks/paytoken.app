"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { supabaseBrowser } from "@/lib/supabaseBrowser";
import { BUSINESS_TYPES, TYPE_KEYS, typeLabel } from "@/lib/businessTypes";
import { useOwner } from "@/components/owner/useOwner";
import Branches from "@/components/owner/Branches";

export default function Dashboard() {
  const router = useRouter();
  const me = useOwner();
  const [shops, setShops] = useState(null);
  const [name, setName] = useState("");
  const [area, setArea] = useState("");
  const [type, setType] = useState("tea");
  const [error, setError] = useState("");

  useEffect(() => {
    supabaseBrowser().from("shops").select("id, owner_id, name, area, payment_mode, business_type, suspended").order("created_at").then(({ data }) => setShops(data || []));
  }, []);

  const create = async (e) => {
    e.preventDefault();
    setError("");
    const { data, error: err } = await supabaseBrowser().from("shops").insert({ name: name.trim(), area: area.trim(), business_type: type }).select("id").single();
    if (err) return setError(err.message);
    router.push(`/dashboard/${data.id}/menu`);
  };

  return (
    <div style={{ display: "grid", gap: 24 }}>
      <div>
        <h1 style={{ fontSize: 32 }}>Your shops</h1>
        <p className="muted">Each shop gets its own menu, QR code and KOT screen.</p>
      </div>
      <Branches />
      {shops === null ? <p className="muted">Loading…</p> : shops.length === 0 ? (
        <p className="card muted">No shops yet. Add your first shop below.</p>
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
      <form onSubmit={create} className="card" style={{ display: "grid", gap: 10 }}>
        <h2 style={{ fontSize: 20 }}>Add a shop</h2>
        <div className="row">
          <input placeholder="Shop name, e.g. Sri Sai Tea Point" required value={name} onChange={(e) => setName(e.target.value)} style={{ flex: "2 1 220px" }} />
          <input placeholder="Area (optional)" value={area} onChange={(e) => setArea(e.target.value)} style={{ flex: "2 1 160px" }} />
          <select value={type} onChange={(e) => setType(e.target.value)} aria-label="Type of shop" style={{ flex: "1 1 160px" }}>
            {TYPE_KEYS.map((k) => <option key={k} value={k}>{BUSINESS_TYPES[k].icon} {BUSINESS_TYPES[k].label}</option>)}
          </select>
          <button className="btn-red" style={{ flex: "1 1 120px" }}>Add shop</button>
        </div>
        {error && <p className="err">{error}</p>}
      </form>
    </div>
  );
}
