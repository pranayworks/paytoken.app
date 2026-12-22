"use client";
import GeoPicker from "@/components/GeoPicker";
import { useState } from "react";
import { Plus, MessageCircle, Copy, CheckCircle2, X } from "lucide-react";
import { BUSINESS_TYPES, TYPE_KEYS } from "@/lib/businessTypes";
import { slugify } from "@/lib/slug";
import { Panel } from "./ui";
import { welcomeMessage, waTo } from "./welcome";
import PlanPicker from "./PlanPicker";
import { planTitle, planPrice } from "@/lib/plans";

const startPlan = (plans) => {
  const p = plans.find((x) => x.active !== false) || null;
  const price = planPrice(p, "monthly");
  return p ? { planKey: p.key, planName: planTitle(p, "monthly"), planAmount: price !== null ? String(price) : "", features: p.unlocks || [] } : { planKey: "", planName: "", planAmount: "" };
};

const empty = { shopName: "", area: "", businessType: "tea", ownerName: "", ownerEmail: "", ownerPhone: "", planName: "", planAmount: "", billingCycle: "monthly", paidUntil: "", slug: "", note: "", starterMenu: true, instagram: "", geo: { lat: null, lng: null, radius: 100, on: false } };

// Create a shop for a paying client and get their welcome link to send on WhatsApp.
export default function AddClient({ api, onDone, close, plans = [] }) {
  const [f, setF] = useState(() => ({ ...empty, ...startPlan(plans) }));
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const [done, setDone] = useState(null);
  const [copied, setCopied] = useState(false);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.type === "checkbox" ? e.target.checked : e.target.value });
  const base = typeof window !== "undefined" ? (process.env.NEXT_PUBLIC_SITE_URL || window.location.origin).replace(/\/+$/, "") : "";

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true); setMsg("");
    const r = await api("POST", { action: "create", ...f, planAmount: Number(f.planAmount || 0), slug: f.slug || slugify(f.shopName) });
    setBusy(false);
    if (!r.ok) return setMsg(r.error || "Could not create");
    setDone({ ...f, ...r, menuUrl: `${base}/${r.slug}` });
    setF({ ...empty, ...startPlan(plans) });
    onDone();
  };

  if (done) {
    const text = welcomeMessage({ shopName: done.shopName, ownerName: done.ownerName, email: done.ownerEmail, link: done.link, menuUrl: done.menuUrl });
    return (
      <Panel title={`${done.shopName} is ready`} icon={CheckCircle2} actions={<button className="ad-icon-btn" aria-label="Close" onClick={close}><X size={16} /></button>}>
        <div style={{ display: "grid", gap: 10 }}>
          <p style={{ margin: 0 }}>Menu link: <a href={done.menuUrl} target="_blank" rel="noreferrer">{done.menuUrl}</a></p>
          {done.link ? <p className="ad-muted" style={{ margin: 0, fontSize: 14 }}>Send the owner their welcome message. The welcome link works once, for 7 days. If they lose it, make a new one with "Login link" on their card.</p>
            : <div className="ad-notice tone-warn">The shop was created, but the login link couldn&apos;t be made. Use &quot;Login link&quot; on their card.</div>}
          <div className="ad-actions">
            {done.link && <a className="ad-btn whatsapp" target="_blank" rel="noreferrer" href={waTo(done.ownerPhone, text)}><MessageCircle size={16} /> Send welcome on WhatsApp</a>}
            {done.link && <button className="ad-btn" onClick={async () => { await navigator.clipboard.writeText(text); setCopied(true); }}><Copy size={16} /> {copied ? "Copied" : "Copy message"}</button>}
            <button className="ad-btn" onClick={close}>Done</button>
          </div>
        </div>
      </Panel>
    );
  }

  return (
    <Panel title="New client" icon={Plus} actions={<button className="ad-icon-btn" aria-label="Close" onClick={close}><X size={16} /></button>}>
      <form onSubmit={submit} className="ad-form">
        <label>Shop name<input required minLength={2} maxLength={80} value={f.shopName} onChange={set("shopName")} /></label>
        <label>Type of shop<select value={f.businessType} onChange={set("businessType")}>{TYPE_KEYS.map((k) => <option key={k} value={k}>{BUSINESS_TYPES[k].label}</option>)}</select></label>
        <label>Area<input maxLength={100} value={f.area} onChange={set("area")} placeholder="e.g. Ameerpet" /></label>
        <label>Short link<input value={f.slug} onChange={(e) => setF({ ...f, slug: slugify(e.target.value) })} placeholder={slugify(f.shopName) || "ravi-tea"} /></label>
        <label>Owner&apos;s name<input maxLength={80} value={f.ownerName} onChange={set("ownerName")} placeholder="e.g. Ravi Kumar" /></label>
        <label>Owner&apos;s email (their login)<input type="email" required value={f.ownerEmail} onChange={set("ownerEmail")} /></label>
        <label>Owner&apos;s WhatsApp<input type="tel" inputMode="numeric" value={f.ownerPhone} onChange={(e) => setF({ ...f, ownerPhone: e.target.value.replace(/\D/g, "").slice(0, 10) })} placeholder="9876543210" /></label>
        <PlanPicker value={f} plans={plans} onChange={(v) => setF({ ...f, ...v })} />
        <label>Paid until<input type="date" value={f.paidUntil} onChange={set("paidUntil")} /></label>
        <label>Shop&apos;s Instagram (optional)<input value={f.instagram} onChange={set("instagram")} placeholder="@ravi.tea" autoCapitalize="none" spellCheck={false} /></label>
        <GeoPicker value={f.geo} onChange={(geo) => setF({ ...f, geo })} />
        <label className="full check"><input type="checkbox" checked={f.starterMenu} onChange={set("starterMenu")} /> Start with a sample {BUSINESS_TYPES[f.businessType].label.toLowerCase()} menu</label>
        <label className="full">Private note<textarea rows={2} maxLength={500} value={f.note} onChange={set("note")} /></label>
        {msg && <div className="ad-notice tone-error full">{msg}</div>}
        <div className="ad-form-actions"><button className="ad-btn primary" disabled={busy}><Plus size={16} /> {busy ? "Creating…" : "Create shop & login"}</button><button type="button" className="ad-btn" onClick={close}>Cancel</button></div>
      </form>
    </Panel>
  );
}
