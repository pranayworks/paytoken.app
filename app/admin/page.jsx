"use client";
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { Store, IndianRupee, AlertTriangle, Inbox, Footprints, CalendarClock, Megaphone, Target, ArrowRight, Phone, Wallet, ListChecks, BellRing, MessageCircle, MoonStar, CheckCircle2 } from "lucide-react";
import { waTo } from "@/components/admin/welcome";
import { whenText, checkInMessage } from "@/lib/renewal";
import AdminShell from "@/components/admin/AdminShell";
import StorageMeter from "@/components/admin/StorageMeter";
import SheetCheck from "@/components/admin/SheetCheck";
import { Stat, Panel, Empty, Progress, Notice, Badge } from "@/components/admin/ui";
import { useAdminApi } from "@/components/admin/useAdminApi";
import { useOwner } from "@/components/owner/useOwner";
import { rupees } from "@/lib/format";
import { PROSPECT_STATUSES } from "@/lib/salesConfig";

const fmt = (d) => (d ? new Date(`${d}T12:00:00+05:30`).toLocaleDateString("en-IN", { day: "numeric", month: "short" }) : "");

// Team console home: the numbers that matter today, and what needs attention.
export default function Overview() {
  const user = useOwner();
  const api = useAdminApi("/api/admin/overview");
  const [d, setD] = useState(null);
  const [error, setError] = useState("");
  const load = useCallback(async () => {
    const r = await api("GET");
    if (r.status === 403) return setError(`This console is only for the Paytoken team. Add your account ID to PLATFORM_ADMIN_IDS in Vercel. Your ID: ${user?.id || "…"}`);
    if (!r.ok) return setError(r.error || "Could not load.");
    setD(r);
  }, [api, user]);
  useEffect(() => { if (user) load(); }, [user, load]);

  return (
    <AdminShell title="Overview" subtitle={d ? `Today, ${new Date(`${d.today}T12:00:00+05:30`).toLocaleDateString("en-IN", { weekday: "long", day: "numeric", month: "long" })}` : ""}>
      {error && <Notice tone="error">{error}</Notice>}
      {!d && !error && <p className="ad-muted">Loading…</p>}
      {d && (
        <>
          <div className="ad-stats">
            <Stat icon={Store} label="Active clients" value={d.clients.active} hint={d.clients.target ? `Goal: ${d.clients.target} · ${d.clients.total} shops in total` : `${d.clients.total} shops in total`} tone="green" />
            <Stat icon={IndianRupee} label="Monthly income" value={rupees(d.clients.planValue)} hint={`${rupees(d.clients.receivedThisMonth)} received · ${rupees(d.clients.renewThisMonth || 0)} more due this month`} />
            <Stat icon={AlertTriangle} label="Overdue clients" value={d.clients.overdue} hint={`${d.clients.dueSoon} renew within 5 days · ${d.clients.paused} paused`} tone={d.clients.overdue ? "red" : undefined} />
            <Stat icon={Inbox} label="New demo requests" value={d.leads.newCount} hint={`${d.leads.thisMonth} this month`} tone="blue" />
          </div>

          <ToDo d={d} />

          <div className="ad-grid-2">
            <Panel title="Field visits this week" icon={Footprints} actions={<Link className="ad-btn small" href="/admin/visits">Open <ArrowRight size={14} /></Link>}>
              <div style={{ display: "grid", gap: 10 }}>
                <div className="ad-row-head"><strong style={{ fontSize: 28 }}>{d.visits.thisWeek}{d.visits.target ? <span className="ad-muted" style={{ fontSize: 16 }}> / {d.visits.target}</span> : null}</strong>
                  <span className="ad-muted" style={{ fontSize: 13 }}>since Monday {fmt(d.weekStart)}</span></div>
                {d.visits.target > 0 && <Progress value={d.visits.thisWeek} max={d.visits.target} />}
                <div className="ad-pipeline" style={{ gridTemplateColumns: "repeat(3, minmax(0,1fr))" }}>
                  {PROSPECT_STATUSES.map(([k, label]) => <div key={k} className="ad-pipe" style={{ cursor: "default" }}><b>{d.visits.pipeline[k] || 0}</b><span>{label}</span></div>)}
                </div>
                <span className="ad-muted" style={{ fontSize: 13 }}>Value of interested shops and demos done: <strong style={{ color: "#111827" }}>{rupees(d.visits.pipelineValue)}</strong> a month</span>
              </div>
            </Panel>

            <Panel title="Follow-ups due" icon={CalendarClock} actions={<Link className="ad-btn small" href="/admin/visits">All visits <ArrowRight size={14} /></Link>}>
              {d.visits.dueToday.length === 0 ? <Empty icon={CalendarClock} title="Nothing due">Follow-ups you set on field visits show up here on their day.</Empty> : (
                <ul className="ad-list" style={{ margin: "-14px -16px" }}>
                  {d.visits.dueToday.map((p) => (
                    <li key={p.id}>
                      <span><strong>{p.shop_name}</strong><br /><span className="ad-muted" style={{ fontSize: 13 }}>{p.area || "—"} · {p.next_follow_up < d.today ? <Badge tone="red">Late · {fmt(p.next_follow_up)}</Badge> : <Badge tone="amber">Today</Badge>}</span></span>
                      {p.phone && <a className="ad-btn small" href={`tel:+91${p.phone}`}><Phone size={14} /> Call</a>}
                    </li>
                  ))}
                </ul>
              )}
            </Panel>

            <Panel title="Marketing this month" icon={Megaphone} actions={<Link className="ad-btn small" href="/admin/marketing">Open <ArrowRight size={14} /></Link>}>
              <div className="ad-stats" style={{ gridTemplateColumns: "repeat(3, minmax(0,1fr))" }}>
                <Stat icon={Wallet} label="Spent" value={rupees(d.marketing.spendThisMonth)} />
                <Stat icon={Target} label="Leads" value={d.marketing.leadsThisMonth} />
                <Stat icon={IndianRupee} label="Per lead" value={d.marketing.leadsThisMonth ? rupees(Math.round(d.marketing.spendThisMonth / d.marketing.leadsThisMonth)) : "—"} />
              </div>
            </Panel>

            <Panel title="Needs attention" icon={AlertTriangle} actions={<Link className="ad-btn small" href="/admin/clients">Clients <ArrowRight size={14} /></Link>}>
              {d.clients.overdueList.length === 0 && d.leads.newCount === 0 ? <Empty icon={AlertTriangle} title="All clear">No overdue clients and no unanswered demo requests.</Empty> : (
                <ul className="ad-list" style={{ margin: "-14px -16px" }}>
                  {d.clients.overdueList.map((s) => <li key={s.id}><span><strong>{s.name}</strong><br /><span className="ad-muted" style={{ fontSize: 13 }}>Plan ended {fmt(s.paid_until)}</span></span><Badge tone="red">Overdue</Badge></li>)}
                  {d.leads.recent.filter((l) => l.status === "new").slice(0, 5).map((l) => (
                    <li key={l.id}><span><strong>{l.shop_name}</strong><br /><span className="ad-muted" style={{ fontSize: 13 }}>{l.name}{l.area ? ` · ${l.area}` : ""}</span></span>
                      <a className="ad-btn small" href={`tel:+91${l.phone}`}><Phone size={14} /> Call</a></li>
                  ))}
                </ul>
              )}
            </Panel>
            <StorageMeter />
            <SheetCheck />
          </div>
        </>
      )}
    </AdminShell>
  );
}

// One list of what the team should do today: renewals, shops that stopped using Paytoken, follow-ups and new demo requests.
function ToDo({ d }) {
  const renewals = d.clients.renewals || [];
  const idle = d.clients.idle || [];
  const follow = d.visits.dueToday || [];
  const fresh = d.leads.recent.filter((l) => l.status === "new");
  const total = renewals.filter((r) => !r.reminded).length + idle.length + follow.length + fresh.length;
  return (
    <Panel title={`Today's to-do${total ? ` (${total})` : ""}`} icon={ListChecks}>
      {total === 0 && renewals.length === 0 ? <Empty icon={CheckCircle2} title="All done">No renewals, idle shops, follow-ups or new demo requests need you today.</Empty> : (
        <ul className="ad-list" style={{ margin: "-14px -16px" }}>
          {renewals.map((c) => (
            <li key={`r${c.id}`}>
              <span><BellRing size={14} style={{ color: "#b45309", verticalAlign: -2 }} /> <strong>Renewal: {c.name}</strong><br />
                <span className="ad-muted" style={{ fontSize: 13 }}><Badge tone={c.days_left < 0 ? "red" : "amber"}>{whenText(c.days_left)}</Badge> {c.plan_amount ? rupees(c.plan_amount) : ""} {c.reminded ? "· reminded ✓" : "· not reminded"}</span></span>
              <button className="ad-btn small whatsapp" onClick={() => window.dispatchEvent(new Event("pt:renewals"))}><MessageCircle size={14} /> Remind</button>
            </li>
          ))}
          {idle.map((s) => (
            <li key={`i${s.id}`}>
              <span><MoonStar size={14} style={{ color: "#6b7280", verticalAlign: -2 }} /> <strong>Not using: {s.name}</strong><br />
                <span className="ad-muted" style={{ fontSize: 13 }}>{s.idle_days === null ? "No QR orders yet" : `No QR orders for ${s.idle_days} days`}{s.area ? ` · ${s.area}` : ""}</span></span>
              {s.owner_phone ? <a className="ad-btn small whatsapp" href={waTo(s.owner_phone, checkInMessage(s, s.idle_days))} target="_blank" rel="noreferrer"><MessageCircle size={14} /> Check in</a>
                : <Link className="ad-btn small" href="/admin/clients">Open</Link>}
            </li>
          ))}
          {follow.map((p) => (
            <li key={`f${p.id}`}>
              <span><Footprints size={14} style={{ verticalAlign: -2 }} /> <strong>Follow up: {p.shop_name}</strong><br /><span className="ad-muted" style={{ fontSize: 13 }}>{p.area || "—"} · {p.next_follow_up < d.today ? `late since ${fmt(p.next_follow_up)}` : "today"}</span></span>
              {p.phone ? <a className="ad-btn small" href={`tel:+91${p.phone}`}><Phone size={14} /> Call</a> : <Link className="ad-btn small" href="/admin/visits">Open</Link>}
            </li>
          ))}
          {fresh.map((l) => (
            <li key={`l${l.id}`}>
              <span><Inbox size={14} style={{ verticalAlign: -2 }} /> <strong>New demo request: {l.shop_name}</strong><br /><span className="ad-muted" style={{ fontSize: 13 }}>{l.name}{l.area ? ` · ${l.area}` : ""}</span></span>
              <a className="ad-btn small" href={`tel:+91${l.phone}`}><Phone size={14} /> Call</a>
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}
