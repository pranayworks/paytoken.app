"use client";
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { TrendingUp, IndianRupee, Target, Store, AlertTriangle, MessageCircle, Phone, Pencil, CheckCircle2, Wallet } from "lucide-react";
import AdminShell from "@/components/admin/AdminShell";
import { Stat, Panel, Empty, Badge, Progress, Notice } from "@/components/admin/ui";
import { useAdminApi } from "@/components/admin/useAdminApi";
import { useOwner } from "@/components/owner/useOwner";
import { waTo } from "@/components/admin/welcome";
import { rupees } from "@/lib/format";

const monthName = (ym) => new Date(`${ym}-15T12:00:00+05:30`).toLocaleDateString("en-IN", { month: "short" });
const TONE = { overdue: "red", due: "amber", dropping: "amber", idle: "gray" };
const LABEL = { overdue: "Overdue", due: "Due soon", dropping: "Orders down", idle: "Not ordering" };
const checkIn = (s) => `Hi ${s.name}, this is Paytoken 🙏 Just checking everything is fine with your QR orders. Anything we can help with?`;

// Revenue: monthly revenue and profit against the target, the trend, new paying shops, shops at risk and who owes.
export default function RevenuePage() {
  const user = useOwner();
  const api = useAdminApi("/api/admin/revenue");
  const [d, setD] = useState(null);
  const [err, setErr] = useState("");
  const [edit, setEdit] = useState(null); // { key, value }
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    const r = await api("GET");
    if (r.status === 403) return setErr("This page is only for the Paytoken team.");
    if (!r.ok) return setErr("Could not load. Please refresh.");
    setErr(""); setD(r);
  }, [api]);
  useEffect(() => { if (user) load(); }, [user, load]);

  const save = async (e) => {
    e.preventDefault();
    setSaving(true);
    const r = await api("PATCH", { key: edit.key, value: Number(String(edit.value).replace(/[^\d]/g, "")) });
    setSaving(false);
    if (!r.ok) return setErr(r.error || "Could not save.");
    setEdit(null); load();
  };

  const max = d ? Math.max(1, ...d.months.map((m) => m.amount)) : 1;
  return (
    <AdminShell title="Revenue" subtitle="Monthly revenue and profit against your target, and the shops that need you">
      {err && <Notice tone="error">{err}</Notice>}
      {!d ? <p className="ad-muted">Loading…</p> : (
        <>
          <div className="ad-stats">
            <Stat icon={IndianRupee} label="Monthly revenue" value={rupees(d.mrr)} hint={`${d.payingShops} paying shop${d.payingShops === 1 ? "" : "s"} · avg ${rupees(d.avgPlan)}`} tone="green" />
            <Stat icon={Wallet} label="Monthly costs" value={rupees(d.costs)} hint={<button type="button" onClick={() => setEdit({ key: "monthly_costs", value: d.costs })} style={{ background: "none", border: 0, padding: 0, color: "inherit", textDecoration: "underline", cursor: "pointer", font: "inherit" }}><Pencil size={12} /> Change</button>} />
            <Stat icon={TrendingUp} label="Monthly profit" value={rupees(d.profit)} hint={`${rupees(d.receivedThisMonth)} received this month`} tone={d.profit >= 0 ? "green" : "red"} />
            <Stat icon={Store} label="New paying shops" value={d.newPaying.length} hint={`this month · ${d.newSignups} signed up`} />
          </div>

          <Panel title="Profit target" icon={Target} actions={<button type="button" className="ad-btn small" onClick={() => setEdit({ key: "profit_target", value: d.target })}><Pencil size={14} /> Change target</button>}>
            <div className="ad-row-head"><strong style={{ fontSize: 28 }}>{rupees(Math.max(0, d.profit))}<span className="ad-muted" style={{ fontSize: 16 }}> / {rupees(d.target)} a month</span></strong>
              <Badge tone={d.stillNeeded === 0 ? "green" : "amber"}>{Math.round(d.progress * 100)}%</Badge></div>
            <Progress value={Math.max(0, d.profit)} max={Math.max(1, d.target)} />
            <p className="ad-muted" style={{ margin: "8px 0 0" }}>
              {d.stillNeeded === 0 ? "🎉 Target reached." : d.shopsNeeded > 0
                ? `${rupees(d.stillNeeded)} more profit a month needed: about ${d.shopsNeeded} more paying shop${d.shopsNeeded === 1 ? "" : "s"} at today's average plan.`
                : `${rupees(d.stillNeeded)} more profit a month needed. Add your first paying shop to see how many more you need.`}
            </p>
          </Panel>

          {edit && (
            <form className="ad-panel" onSubmit={save} style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap", padding: 12 }}>
              <label style={{ fontWeight: 600 }}>{edit.key === "monthly_costs" ? "Monthly costs (₹)" : "Monthly profit target (₹)"}
                <input inputMode="numeric" value={edit.value} onChange={(e) => setEdit({ ...edit, value: e.target.value.replace(/[^\d]/g, "").slice(0, 9) })} style={{ marginLeft: 8, width: 140 }} autoFocus aria-label={edit.key === "monthly_costs" ? "Monthly costs" : "Monthly profit target"} />
              </label>
              <button className="ad-btn primary" disabled={saving}>{saving ? "Saving…" : "Save"}</button>
              <button type="button" className="ad-btn" onClick={() => setEdit(null)}>Cancel</button>
            </form>
          )}

          <Panel title="Money received, last 6 months" icon={TrendingUp}>
            <div className="rev-chart" role="img" aria-label={d.months.map((m) => `${monthName(m.month)} ${rupees(m.amount)}`).join(", ")} style={{ display: "grid", gridTemplateColumns: "repeat(6, 1fr)", gap: 8, alignItems: "end", height: 160 }}>
              {d.months.map((m) => (
                <div key={m.month} style={{ display: "grid", gap: 4, alignItems: "end", height: "100%", textAlign: "center" }}>
                  <span style={{ fontSize: 11 }} className="ad-muted">{m.amount ? rupees(m.amount) : ""}</span>
                  <div style={{ height: `${Math.max(2, (m.amount / max) * 110)}px`, background: m.month === d.today.slice(0, 7) ? "var(--ad-accent, #e8344e)" : "#f3b3bd", borderRadius: 6 }} />
                  <span style={{ fontSize: 12 }}>{monthName(m.month)}</span>
                </div>
              ))}
            </div>
            {d.newPaying.length > 0 && <p className="ad-muted" style={{ margin: "10px 0 0" }}>New this month: {d.newPaying.map((s) => s.name).join(", ")}</p>}
          </Panel>

          <Panel title={`Shops at risk (${d.atRisk.length})`} icon={AlertTriangle}>
            {d.atRisk.length === 0 ? <Empty icon={CheckCircle2} title="All good">No overdue plans, no shops that stopped ordering.</Empty> : (
              <ul className="ad-list">
                {d.atRisk.map((s) => (
                  <li key={s.id} className="risk-row" style={{ display: "flex", flexWrap: "wrap", gap: 8, justifyContent: "space-between", alignItems: "center" }}>
                    <span><strong>{s.name}</strong>{s.area ? <span className="ad-muted"> · {s.area}</span> : null}{s.value ? <span className="ad-muted"> · {rupees(s.value)}/month</span> : null}<br />
                      <span style={{ display: "inline-flex", gap: 6, flexWrap: "wrap", marginTop: 4 }}>{s.reasons.map((r) => <Badge key={r.kind} tone={TONE[r.kind]}>{LABEL[r.kind]}: {r.text}</Badge>)}</span></span>
                    <span style={{ display: "inline-flex", gap: 6, flexShrink: 0 }}>
                      {s.owner_phone && <a className="ad-btn small whatsapp" href={waTo(s.owner_phone, checkIn(s))} target="_blank" rel="noreferrer"><MessageCircle size={14} /> Check in</a>}
                      {s.owner_phone && <a className="ad-btn small" href={`tel:+91${String(s.owner_phone).slice(-10)}`}><Phone size={14} /> Call</a>}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </Panel>

          <Panel title={`Payments due (${d.dues.length}) · ${rupees(d.dueTotal)}`} icon={Wallet} actions={<Link className="ad-btn small" href="/admin/payments">All payments</Link>}>
            {d.dues.length === 0 ? <Empty icon={CheckCircle2} title="Nothing due">No plan ends in the next 7 days and none is overdue.</Empty> : (
              <ul className="ad-list">
                {d.dues.map((s) => (
                  <li key={s.id} className="due-row" style={{ display: "flex", flexWrap: "wrap", gap: 8, justifyContent: "space-between", alignItems: "center" }}>
                    <span><strong>{s.name}</strong> · {rupees(s.plan_amount)}{s.billing_cycle === "yearly" ? "/year" : "/month"}<br />
                      <span className="ad-muted" style={{ fontSize: 13 }}>{s.days_left < 0 ? `Plan ended ${-s.days_left} day${s.days_left === -1 ? "" : "s"} ago` : s.days_left === 0 ? "Plan ends today" : `Plan ends in ${s.days_left} day${s.days_left === 1 ? "" : "s"}`}</span></span>
                    <span style={{ display: "inline-flex", gap: 6, alignItems: "center", flexShrink: 0 }}>
                      <Badge tone={s.days_left < 0 ? "red" : "amber"}>{s.days_left < 0 ? "Overdue" : "Due"}</Badge>
                      {s.owner_phone ? <a className="ad-btn small whatsapp" href={waTo(s.owner_phone, s.message)} target="_blank" rel="noreferrer"><MessageCircle size={14} /> Remind</a> : <span className="ad-muted" style={{ fontSize: 12 }}>No phone</span>}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </Panel>
        </>
      )}
    </AdminShell>
  );
}
