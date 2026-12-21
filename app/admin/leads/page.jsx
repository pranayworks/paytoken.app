"use client";
import { useCallback, useEffect, useState } from "react";
import { Download, Search, Phone, MessageCircle, Inbox, CalendarClock, Handshake, Footprints, MapPin, Clock } from "lucide-react";
import AdminShell from "@/components/admin/AdminShell";
import { Panel, Empty, Notice, Toast, Badge, Stat } from "@/components/admin/ui";
import { useAdminApi } from "@/components/admin/useAdminApi";
import { useOwner } from "@/components/owner/useOwner";
import { downloadCsv } from "@/lib/csv";

const STATUSES = [["new", "New"], ["contacted", "Contacted"], ["demo_done", "Demo done"], ["won", "Won"], ["lost", "Lost"]];
const TONE = { new: "blue", contacted: "amber", demo_done: "purple", won: "green", lost: "red" };
const TYPE_TO_KEY = { "Tea / coffee stall": "tea", "Tiffin centre": "tiffin", "Juice / beverages": "juice", "Bakery / sweets": "bakery" };
const when = (iso) => new Date(iso).toLocaleString("en-IN", { timeZone: "Asia/Kolkata", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

// Everyone who booked a demo or referred a shop on the website.
export default function LeadsPage() {
  const user = useOwner();
  const api = useAdminApi("/api/leads");
  const sales = useAdminApi("/api/admin/sales");
  const plansApi = useAdminApi("/api/admin/plans");
  const [plans, setPlans] = useState([]);
  useEffect(() => { plansApi("GET").then((r) => r.ok && setPlans(r.plans)); }, [plansApi]);
  const planLabel = (l) => { const p = plans.find((x) => x.key === l.plan_key); return l.plan_key ? `${p ? p.name : l.plan_key} · ${l.billing_cycle === "yearly" ? "Yearly" : "Monthly"}` : ""; };
  const [leads, setLeads] = useState(null);
  const [error, setError] = useState("");
  const [msg, setMsg] = useState(null);
  const closeMsg = useCallback(() => setMsg(null), []);
  const [filter, setFilter] = useState("all");
  const [q, setQ] = useState("");

  const load = useCallback(async () => {
    const r = await api("GET");
    if (r.status === 403) return setError(`This page is only for the Paytoken team. Add your account ID to PLATFORM_ADMIN_IDS in Vercel. Your account ID: ${user?.id || ""}`);
    if (!r.ok) return setError("Could not load demo requests.");
    setLeads(r.leads);
  }, [api, user]);
  useEffect(() => { if (user) load(); }, [user, load]);

  const setStatus = async (id, status) => {
    setLeads((ls) => ls.map((l) => (l.id === id ? { ...l, status } : l)));
    await api("PATCH", { id, status });
    window.dispatchEvent(new Event("pt-counts"));
  };
  const toVisits = async (l) => {
    const r = await sales("POST", { action: "create", shopName: l.shop_name, ownerName: l.name, phone: l.phone, area: l.area, businessType: TYPE_TO_KEY[l.shop_type] || "other",
      source: l.source === "referral" ? "referral" : "website", status: "to_visit", nextFollowUp: l.preferred_at ? l.preferred_at.slice(0, 10) : "", notes: l.message || "" });
    setMsg(r.ok ? { tone: "ok", text: `${l.shop_name} added to Field visits.` } : { tone: "error", text: r.error || "Could not add" });
    if (r.ok && l.status === "new") setStatus(l.id, "contacted");
  };

  const all = leads || [];
  const shown = all.filter((l) => filter === "all" || l.status === filter)
    .filter((l) => !q || `${l.name} ${l.shop_name} ${l.area} ${l.phone} ${l.message}`.toLowerCase().includes(q.toLowerCase()));
  const month = new Date(Date.now() + 5.5 * 3600000).toISOString().slice(0, 7);

  const exportCsv = () => downloadCsv("paytoken-demo-requests.csv", [
    [(l) => when(l.created_at), "Received"], ["name", "Name"], ["phone", "Phone"], ["shop_name", "Shop"], ["shop_type", "Type"], [(l) => planLabel(l), "Plan chosen"], ["area", "Area"],
    [(l) => (l.preferred_at ? when(l.preferred_at) : ""), "Preferred time"], ["message", "Message"], ["status", "Status"], ["source", "Source"], ["referrer_name", "Referred by"],
  ], shown);

  return (
    <AdminShell title="Demo requests" subtitle="People who booked a demo or referred a shop on the website."
      actions={<button className="ad-btn" onClick={exportCsv} disabled={!shown.length}><Download size={16} /> Export</button>}>
      {error && <Notice tone="error">{error}</Notice>}
      <Toast msg={msg} onClose={closeMsg} />
      {!leads && !error && <p className="ad-muted">Loading…</p>}
      {leads && (
        <>
          <div className="ad-stats">
            <Stat icon={Inbox} label="New" value={all.filter((l) => l.status === "new").length} tone="blue" hint="Not contacted yet" />
            <Stat icon={CalendarClock} label="This month" value={all.filter((l) => l.created_at.slice(0, 7) === month).length} />
            <Stat icon={Handshake} label="Won" value={all.filter((l) => l.status === "won").length} tone="green" />
            <Stat icon={Footprints} label="Referrals" value={all.filter((l) => l.source === "referral").length} />
          </div>
          <div className="ad-toolbar">
            <label className="ad-search"><Search size={16} /><input type="search" placeholder="Search name, shop, area, phone" value={q} onChange={(e) => setQ(e.target.value)} /></label>
            <div className="ad-seg" role="group" aria-label="Filter">
              {[["all", "All"], ...STATUSES].map(([k, l]) => <button key={k} type="button" aria-pressed={filter === k} onClick={() => setFilter(k)}>{l} ({k === "all" ? all.length : all.filter((x) => x.status === k).length})</button>)}
            </div>
          </div>
          <Panel title={`${shown.length} request${shown.length === 1 ? "" : "s"}`} icon={Inbox}>
            <div style={{ margin: "-14px -16px" }}>
              {shown.length === 0 ? <Empty icon={Inbox} title="No demo requests here">Requests from the website&apos;s “Book a free demo” and “Refer a shop” forms appear here.</Empty> : shown.map((l) => (
                <div key={l.id} className="ad-row">
                  <div className="ad-row-head">
                    <div>
                      <div className="ad-row-title">{l.shop_name}</div>
                      <div className="ad-row-sub">
                        <span>{l.name}</span><span>{l.shop_type}</span>
                        {l.area && <span><MapPin size={13} /> {l.area}</span>}
                        <span><Clock size={13} /> {when(l.created_at)}</span>
                      </div>
                    </div>
                    <div className="ad-actions" style={{ alignItems: "center" }}>
                      {l.source === "referral" && <Badge tone="purple">Referral</Badge>}
                      {l.plan_key && <Badge tone="amber">Wants: {planLabel(l)}</Badge>}
                      <select value={l.status} onChange={(e) => setStatus(l.id, e.target.value)} aria-label={`Status for ${l.shop_name}`} style={{ minHeight: 32 }}>
                        {STATUSES.map(([v, label]) => <option key={v} value={v}>{label}</option>)}
                      </select>
                      <Badge tone={TONE[l.status]}>{STATUSES.find(([v]) => v === l.status)?.[1]}</Badge>
                    </div>
                  </div>
                  {(l.preferred_at || l.source === "referral" || l.message) && (
                    <dl className="ad-facts">
                      {l.preferred_at && <div><dt>Preferred demo time</dt><dd>{when(l.preferred_at)}</dd></div>}
                      {l.source === "referral" && <div><dt>Referred by</dt><dd>{l.referrer_name} · {l.referrer_phone}</dd></div>}
                      {l.message && <div style={{ gridColumn: "1 / -1" }}><dt>Message</dt><dd style={{ fontWeight: 500 }}>{l.message}</dd></div>}
                    </dl>
                  )}
                  <div className="ad-actions">
                    <a className="ad-btn small" href={`tel:+91${l.phone}`}><Phone size={14} /> {l.phone}</a>
                    <a className="ad-btn small whatsapp" target="_blank" rel="noreferrer"
                      href={`https://wa.me/91${l.phone}?text=${encodeURIComponent(`Hi ${l.name}, this is Paytoken. Thanks for booking a demo for ${l.shop_name}! When can we visit?`)}`}><MessageCircle size={14} /> WhatsApp</a>
                    <button className="ad-btn small" onClick={() => toVisits(l)}><Footprints size={14} /> Add to field visits</button>
                  </div>
                </div>
              ))}
            </div>
          </Panel>
          <p className="ad-muted" style={{ fontSize: 12, margin: 0 }}>Your account ID: {user?.id}</p>
        </>
      )}
    </AdminShell>
  );
}
