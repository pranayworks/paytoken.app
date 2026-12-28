"use client";
import { use, useCallback, useEffect, useState } from "react";
import ShopFrame from "@/components/owner/ShopFrame";
import Locked from "@/components/owner/Locked";
import { hasFeature } from "@/lib/features";
import { supabaseBrowser } from "@/lib/supabaseBrowser";
import Attendance from "@/components/owner/Attendance";
import StaffPerformance from "@/components/owner/StaffPerformance";
import { useTr } from "@/components/owner/OwnerShell";

const ROLES = {
  partner: ["Co-owner", "Full access like the owner, with their own login (partner, family member)"],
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
const site = () => (typeof window !== "undefined" ? window.location.origin : "");
const message = (shop, name, link) => `Hi ${name || ""}, you've been added to ${shop.name} on Paytoken.\n\n1) Open this link and set your password (works once, for 7 days):\n${link}\n\n2) After that, sign in any time at ${site()}/login with your mobile number and password.\n\n3) Attendance: scan the QR on the counter screen when you come in and when you leave.`;

// Staff logins: each person signs in with their mobile number and a password, and sees only the pages for their role.
function Staff({ shop }) {
  const tr = useTr();
  const [list, setList] = useState(null);
  const [form, setForm] = useState({ phone: "", name: "", role: "waiter" });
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
    if (!r.ok) return setMsg({ ok: false, text: tr(r.error || "Could not add.") });
    setMsg({ ok: true, text: tr("{name} added as {role}. Send them their login link below.", { name: form.name, role: tr(ROLES[form.role][0]) }) });
    if (r.link) setLink({ name: form.name, phone: form.phone, link: r.link });
    setForm({ phone: "", name: "", role: form.role });
    load();
  };
  const act = async (m, action, extra = {}) => {
    if (action === "remove" && !window.confirm(tr("Remove {name}? They lose access straight away.", { name: m.name || m.phone || m.email }))) return;
    const r = await api(shop.id, "POST", { action, id: m.id, ...extra });
    if (!r.ok) return setMsg({ ok: false, text: r.error || "Could not do that." });
    if (action === "link" && r.link) setLink({ name: m.name, phone: m.phone, link: r.link });
    load();
  };

  return (
    <div style={{ display: "grid", gap: 16 }}>
      <form className="card res-form" onSubmit={add}>
        <h3 style={{ margin: 0 }}>{tr("Add a staff login")}</h3>
        <label>{tr("Name")}<input required maxLength={60} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="e.g. Sai" /></label>
        <label>{tr("Mobile number (their login)")}<input type="tel" inputMode="numeric" required pattern="[6-9][0-9]{9}" title={tr("10-digit mobile number")} value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value.replace(/\D/g, "").slice(-10) })} placeholder="9876543210" /></label>
        <label>{tr("Role")}<select value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value })}>
          {Object.entries(ROLES).map(([k, [l]]) => <option key={k} value={k}>{tr(l)}</option>)}
        </select></label>
        <p className="wide ad-muted" style={{ margin: 0, fontSize: 13 }}>{tr(ROLES[form.role][1])}.</p>
        <div className="res-actions"><button className="ad-btn primary" disabled={busy}>{busy ? tr("Adding…") : tr("Add staff")}</button></div>
      </form>
      {msg && <p className={msg.ok ? "okmsg" : "err"} role="status">{msg.text}</p>}
      {link && (
        <div className="card" style={{ display: "grid", gap: 8 }}>
          <strong>{tr("Login link for {name}", { name: link.name || tr("your staff member") })}</strong>
          <p className="ad-muted" style={{ margin: 0, fontSize: 13 }}>{tr("They open it once, set a password, and then sign in with their mobile number. Works for 7 days.")}</p>
          <div className="res-actions">
            <a className="ad-btn success" target="_blank" rel="noreferrer" href={`https://wa.me/${link.phone ? `91${link.phone}` : ""}?text=${encodeURIComponent(message(shop, link.name, link.link))}`}>{tr("Send on WhatsApp")}</a>
            <button type="button" className="ad-btn" onClick={() => navigator.clipboard?.writeText(link.link)}>{tr("Copy link")}</button>
          </div>
        </div>
      )}
      <div className="card" style={{ padding: 0 }}>
        {list === null ? <p className="ad-muted" style={{ padding: 16 }}>{tr("Loading…")}</p> : list.length === 0 ? <p className="ad-muted" style={{ padding: 16, margin: 0 }}>{tr("No staff yet. Add your cashier, waiters and kitchen above.")}</p> : list.map((m) => (
          <div key={m.id} className="staff-row">
            <div style={{ flex: "1 1 200px" }}><strong>{m.name || m.phone || m.email}</strong><div className="ad-muted" style={{ fontSize: 13 }}>{m.phone ? `📱 ${m.phone}` : m.email}</div></div>
            <select value={m.role} onChange={(e) => act(m, "role", { role: e.target.value })} aria-label={`Role for ${m.name || m.phone || m.email}`}>
              {Object.entries(ROLES).map(([k, [l]]) => <option key={k} value={k}>{tr(l)}</option>)}
            </select>
            <button type="button" className="ad-btn small" onClick={() => act(m, "link")}>{tr("New login link")}</button>
            <button type="button" className="ad-btn small danger" onClick={() => act(m, "remove")}>{tr("Remove")}</button>
          </div>
        ))}
      </div>
      <Attendance shop={shop} />
      {["owner", "manager"].includes(shop.role || "owner") && <StaffPerformance shop={shop} />}
    </div>
  );
}

export default function StaffPage({ params }) {
  const { shopId } = use(params);
  return <ShopFrame shopId={shopId} page="staff">{(shop) => <Staff shop={shop} />}</ShopFrame>;
}
