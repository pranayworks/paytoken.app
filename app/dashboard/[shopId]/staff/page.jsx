"use client";
import { use, useCallback, useEffect, useState } from "react";
import ShopFrame from "@/components/owner/ShopFrame";
import Locked from "@/components/owner/Locked";
import { hasFeature } from "@/lib/features";
import { supabaseBrowser } from "@/lib/supabaseBrowser";
import Attendance from "@/components/owner/Attendance";

const ROLES = {
  manager: ["Manager", "Everything except Staff and Settings: orders, tables, bills, menu, sales report"],
  cashier: ["Cashier", "Live orders, tables, reservations; prints bills and takes payments"],
  waiter: ["Waiter", "Live orders, tables, reservations; seats guests and prints bills (no payments)"],
  kitchen: ["Kitchen", "Live orders only: marks orders ready and items sold out"],
};
const api = async (shopId, method, body) => {
  const { data } = await supabaseBrowser().auth.getSession();
  const r = await fetch(`/api/shops/${shopId}/staff`, { method, headers: { "Content-Type": "application/json", Authorization: `Bearer ${data.session?.access_token || ""}` }, body: body ? JSON.stringify(body) : undefined });
  return { ok: r.ok, ...(await r.json().catch(() => ({}))) };
};
const message = (shop, name, link) => `Hi ${name || ""}, you've been added to ${shop.name} on Paytoken.\n\n1) Open this link and set your password (works once, about 1 hour):\n${link}\n\n2) After that, sign in at the Paytoken website → Shop login.`;

// Staff logins: each person signs in with their own email and sees only the pages for their role.
function Staff({ shop }) {
  const [list, setList] = useState(null);
  const [form, setForm] = useState({ email: "", name: "", role: "waiter" });
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState(null);
  const [link, setLink] = useState(null); // { name, link }
  const load = useCallback(async () => { const r = await api(shop.id, "GET"); setList(r.staff || []); }, [shop.id]);
  useEffect(() => { load(); }, [load]);
  if (!hasFeature(shop, "staff")) return <Locked shop={shop} feature="staff" />;

  const add = async (e) => {
    e.preventDefault();
    setBusy(true); setMsg(null); setLink(null);
    const r = await api(shop.id, "POST", { action: "add", ...form });
    setBusy(false);
    if (!r.ok) return setMsg({ ok: false, text: r.error || "Could not add." });
    setMsg({ ok: true, text: `${form.name || form.email} added as ${ROLES[form.role][0]}. Send them their login link below.` });
    if (r.link) setLink({ name: form.name, link: r.link });
    setForm({ email: "", name: "", role: form.role });
    load();
  };
  const act = async (m, action, extra = {}) => {
    if (action === "remove" && !window.confirm(`Remove ${m.name || m.email}? They lose access straight away.`)) return;
    const r = await api(shop.id, "POST", { action, id: m.id, ...extra });
    if (!r.ok) return setMsg({ ok: false, text: r.error || "Could not do that." });
    if (action === "link" && r.link) setLink({ name: m.name, link: r.link });
    load();
  };

  return (
    <div style={{ display: "grid", gap: 16 }}>
      <form className="card res-form" onSubmit={add}>
        <h3 style={{ margin: 0 }}>Add a staff login</h3>
        <label>Name<input maxLength={60} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="e.g. Sai" /></label>
        <label>Email<input type="email" required value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} placeholder="sai@gmail.com" /></label>
        <label>Role<select value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value })}>
          {Object.entries(ROLES).map(([k, [l]]) => <option key={k} value={k}>{l}</option>)}
        </select></label>
        <p className="wide ad-muted" style={{ margin: 0, fontSize: 13 }}>{ROLES[form.role][1]}.</p>
        <div className="res-actions"><button className="ad-btn primary" disabled={busy}>{busy ? "Adding…" : "Add staff"}</button></div>
      </form>
      {msg && <p className={msg.ok ? "okmsg" : "err"} role="status">{msg.text}</p>}
      {link && (
        <div className="card" style={{ display: "grid", gap: 8 }}>
          <strong>Login link for {link.name || "your staff member"}</strong>
          <p className="ad-muted" style={{ margin: 0, fontSize: 13 }}>Works once, for about an hour. Send it on WhatsApp now.</p>
          <div className="res-actions">
            <a className="ad-btn success" target="_blank" rel="noreferrer" href={`https://wa.me/?text=${encodeURIComponent(message(shop, link.name, link.link))}`}>Send on WhatsApp</a>
            <button type="button" className="ad-btn" onClick={() => navigator.clipboard?.writeText(link.link)}>Copy link</button>
          </div>
        </div>
      )}
      <div className="card" style={{ padding: 0 }}>
        {list === null ? <p className="ad-muted" style={{ padding: 16 }}>Loading…</p> : list.length === 0 ? <p className="ad-muted" style={{ padding: 16, margin: 0 }}>No staff yet. Add your cashier, waiters and kitchen above.</p> : list.map((m) => (
          <div key={m.id} className="staff-row">
            <div style={{ flex: "1 1 200px" }}><strong>{m.name || m.email}</strong><div className="ad-muted" style={{ fontSize: 13 }}>{m.email}</div></div>
            <select value={m.role} onChange={(e) => act(m, "role", { role: e.target.value })} aria-label={`Role for ${m.name || m.email}`}>
              {Object.entries(ROLES).map(([k, [l]]) => <option key={k} value={k}>{l}</option>)}
            </select>
            <button type="button" className="ad-btn small" onClick={() => act(m, "link")}>New login link</button>
            <button type="button" className="ad-btn small danger" onClick={() => act(m, "remove")}>Remove</button>
          </div>
        ))}
      </div>
      <Attendance shop={shop} />
    </div>
  );
}

export default function StaffPage({ params }) {
  const { shopId } = use(params);
  return <ShopFrame shopId={shopId} page="staff">{(shop) => <Staff shop={shop} />}</ShopFrame>;
}
