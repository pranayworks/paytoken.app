"use client";
import { useCallback, useEffect, useState } from "react";
import { useOwner } from "@/components/owner/useOwner";
import AdminShell from "@/components/admin/AdminShell";
import { Panel, Empty, Notice } from "@/components/admin/ui";
import { Plus, UtensilsCrossed, Copy, Printer, ExternalLink, Trash2, Save } from "lucide-react";
import { supabaseBrowser } from "@/lib/supabaseBrowser";

// Food courts and drive-ins: many shops under one QR. The team makes a court, ticks its shops, and prints ONE
// poster. Customers scan it, see every shop, order from several in one cart and pay each shop separately.
export default function CourtsAdmin() {
  const user = useOwner();
  const [d, setD] = useState(null);
  const [error, setError] = useState("");
  const [msg, setMsg] = useState("");
  const [f, setF] = useState({ name: "", area: "" });
  const [pick, setPick] = useState({}); // court id -> Set of shop ids being edited
  const [q, setQ] = useState("");

  const api = useCallback(async (method, body) => {
    const { data } = await supabaseBrowser().auth.getSession();
    const r = await fetch("/api/admin/courts", { method, headers: { "Content-Type": "application/json", Authorization: `Bearer ${data.session?.access_token || ""}` }, body: body ? JSON.stringify(body) : undefined, cache: "no-store" });
    return { ok: r.ok, status: r.status, ...(await r.json().catch(() => ({}))) };
  }, []);
  const load = useCallback(async () => {
    const r = await api("GET");
    if (r.status === 403) return setError("This page is only for the Paytoken team.");
    if (!r.ok) return setError(r.error || "Could not load.");
    setError(""); setD(r);
    setPick(Object.fromEntries((r.courts || []).map((c) => [c.id, new Set((r.shops || []).filter((s) => s.court_id === c.id).map((s) => s.id))])));
  }, [api]);
  useEffect(() => { if (user) load(); }, [user, load]);

  const origin = typeof window !== "undefined" ? window.location.origin : "";
  const create = async (e) => {
    e.preventDefault(); setMsg("");
    const r = await api("POST", { action: "create", ...f });
    if (!r.ok) return setMsg(r.error || "Could not save");
    setF({ name: "", area: "" }); setMsg("Food court made. Now tick its shops below and save."); load();
  };
  const toggle = (courtId, shopId) => setPick((p) => { const s = new Set(p[courtId]); s.has(shopId) ? s.delete(shopId) : s.add(shopId); return { ...p, [courtId]: s }; });
  const saveShops = async (c) => {
    const r = await api("POST", { action: "shops", id: c.id, shopIds: [...(pick[c.id] || [])] });
    setMsg(r.ok ? `${c.name}: ${r.count} shop${r.count === 1 ? "" : "s"} saved.` : r.error || "Could not save"); load();
  };
  const remove = async (c) => { if (!confirm(`Delete ${c.name}? Its shops stay; only the shared QR stops working.`)) return; await api("POST", { action: "delete", id: c.id }); load(); };
  const copy = (t) => { try { navigator.clipboard.writeText(t); setMsg("Link copied."); } catch { setMsg(t); } };

  const shops = d?.shops || [];
  const match = (s) => !q.trim() || `${s.name} ${s.area}`.toLowerCase().includes(q.trim().toLowerCase());
  return (
    <AdminShell title="Food courts" subtitle="One QR for many shops (drive-ins, food courts). Customers order from several shops in one cart and pay each shop separately; each shop's money goes to its own bank.">
      {error && <Notice tone="error">{error}</Notice>}
      {msg && <Notice tone={/could|fail|taken|need|give/i.test(msg) ? "error" : "ok"}>{msg}</Notice>}
      {!error && (
        <Panel title="Make a food court" icon={Plus}>
          <form onSubmit={create} className="ad-form">
            <label>Name<input required minLength={2} maxLength={80} value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} placeholder="e.g. Gachibowli Drive-In" /></label>
            <label>Area<input maxLength={80} value={f.area} onChange={(e) => setF({ ...f, area: e.target.value })} placeholder="e.g. Gachibowli, Hyderabad" /></label>
            <div className="ad-form-actions"><button className="ad-btn primary"><Plus size={16} /> Make food court</button></div>
          </form>
        </Panel>
      )}
      {d && d.courts.length === 0 && <Panel title="Food courts" icon={UtensilsCrossed}><Empty icon={UtensilsCrossed} title="No food courts yet">Make one above, then tick its shops.</Empty></Panel>}
      {(d?.courts || []).map((c) => {
        const link = `${origin}/c/${c.slug}`;
        const chosen = pick[c.id] || new Set();
        const others = shops.filter((s) => s.court_id && s.court_id !== c.id);
        return (
          <Panel key={c.id} title={`${c.name}${c.area ? ` · ${c.area}` : ""}`} icon={UtensilsCrossed}
            actions={<span className={`ad-badge tone-${c.active ? "green" : "gray"}`}>{chosen.size} shop{chosen.size === 1 ? "" : "s"}</span>}>
            <div className="ad-actions" style={{ marginTop: 0 }}>
              <button className="ad-btn small" onClick={() => copy(link)}><Copy size={14} /> Copy link</button>
              <a className="ad-btn small" href={link} target="_blank" rel="noopener noreferrer"><ExternalLink size={14} /> Open</a>
              <a className="ad-btn small" href={`/poster/court/${c.slug}`} target="_blank" rel="noopener noreferrer"><Printer size={14} /> Poster (one QR)</a>
              <button className="ad-btn small danger" onClick={() => remove(c)}><Trash2 size={14} /> Delete</button>
            </div>
            <p className="ad-muted" style={{ fontSize: 13, margin: "10px 0 6px" }}>Tick the shops in this food court. Shops without online payment take cash at their counter until their own Cashfree is connected.</p>
            <input className="ad-input" style={{ width: "100%", marginBottom: 8 }} placeholder="Find a shop…" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Find a shop" />
            <div style={{ maxHeight: 280, overflow: "auto", border: "1px solid var(--ad-line)", borderRadius: 10 }}>
              {shops.filter(match).sort((a, b2) => (pick[c.id]?.has(b2.id) ? 1 : 0) - (pick[c.id]?.has(a.id) ? 1 : 0)).map((s) => (
                <label key={s.id} style={{ display: "flex", alignItems: "center", gap: 10, padding: "8px 12px", borderBottom: "1px solid var(--ad-line)", minHeight: 44, cursor: "pointer" }}>
                  <input type="checkbox" checked={chosen.has(s.id)} onChange={() => toggle(c.id, s.id)} />
                  <span style={{ flex: 1, minWidth: 0 }}><strong>{s.name}</strong>{s.area ? <span className="ad-muted"> · {s.area}</span> : null}</span>
                  <span className={`ad-badge tone-${s.online ? "green" : "gray"}`}>{s.online ? "UPI" : "Cash only"}</span>
                  {others.some((o) => o.id === s.id) && !chosen.has(s.id) && <span className="ad-badge tone-amber">In another court</span>}
                </label>
              ))}
            </div>
            <div className="ad-actions"><button className="ad-btn primary small" onClick={() => saveShops(c)}><Save size={14} /> Save shops</button></div>
          </Panel>
        );
      })}
    </AdminShell>
  );
}
