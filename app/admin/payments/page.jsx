"use client";
import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { Wallet, IndianRupee, AlertTriangle, CalendarClock, Download, Search, FileText, MessageCircle, Repeat, ReceiptText } from "lucide-react";
import AdminShell from "@/components/admin/AdminShell";
import { Stat, Panel, Empty, Notice, Badge } from "@/components/admin/ui";
import { useAdminApi } from "@/components/admin/useAdminApi";
import { useOwner } from "@/components/owner/useOwner";
import { getInvoice } from "@/components/admin/invoice";
import { waTo } from "@/components/admin/welcome";
import { rupees } from "@/lib/format";
import { downloadCsv } from "@/lib/csv";
import { daysLeft, whenText, niceDate, invoiceNo, renewalMessage } from "@/lib/renewal";
import { monthlyValue, PAYMENT_KINDS } from "@/lib/plans";
import PlanUpiPanel from "@/components/admin/PlanUpiPanel";

const FILTERS = [["all", "All"], ["overdue", "Overdue"], ["week", "Due in 7 days"], ["month", "Due this month"], ["monthly", "Pays monthly"], ["yearly", "Pays yearly"], ["nodate", "No plan date"], ["paused", "Paused"]];
const monthName = (ym) => new Date(`${ym}-15T12:00:00+05:30`).toLocaleDateString("en-IN", { month: "long", year: "numeric" });

// Who pays what: every shop's plan, price, next due date and payments, plus every payment received.
export default function PaymentsPage() {
  const user = useOwner();
  const api = useAdminApi("/api/admin/clients");
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  const [tab, setTab] = useState("shops");
  const [filter, setFilter] = useState("all");
  const [q, setQ] = useState("");
  const [month, setMonth] = useState("");

  const load = useCallback(async () => {
    const r = await api("GET");
    if (r.status === 403) return setError("This page is only for the Paytoken team.");
    if (!r.ok) return setError(r.error || "Could not load payments.");
    setData(r);
    setMonth((m) => m || r.today.slice(0, 7));
  }, [api]);
  useEffect(() => { if (user) load(); }, [user, load]);

  const today = data?.today || "";
  const monthEnd = today ? new Date(Date.UTC(+today.slice(0, 4), +today.slice(5, 7), 0)).toISOString().slice(0, 10) : "";

  const rows = useMemo(() => (data?.clients || []).map((c) => {
    const pays = [...c.payments].sort((a, b) => b.paid_on.localeCompare(a.paid_on));
    const left = daysLeft(c.paid_until, today);
    return {
      ...c, last: pays[0] || null, left,
      cycle: c.billing_cycle === "yearly" ? "yearly" : "monthly",
      perMonth: monthlyValue(c.plan_amount, c.billing_cycle),
      setupPaid: pays.some((p) => p.kind === "setup"),
    };
  }).sort((a, b) => (a.left ?? 99999) - (b.left ?? 99999)), [data, today]);

  const live = rows.filter((r) => !r.suspended);
  const stats = useMemo(() => {
    const ym = today.slice(0, 7);
    const allPays = rows.flatMap((r) => r.payments);
    return {
      received: allPays.filter((p) => p.paid_on.slice(0, 7) === ym).reduce((n, p) => n + p.amount, 0),
      monthlyIncome: live.filter((r) => r.left !== null && r.left >= 0).reduce((n, r) => n + r.perMonth, 0),
      dueThisMonth: live.filter((r) => r.paid_until && r.paid_until >= today && r.paid_until <= monthEnd),
      overdue: live.filter((r) => r.left !== null && r.left < 0),
    };
  }, [rows, live, today, monthEnd]);

  const is = (r, k) => ({
    all: true,
    overdue: !r.suspended && r.left !== null && r.left < 0,
    week: !r.suspended && r.left !== null && r.left >= 0 && r.left <= 7,
    month: !r.suspended && !!r.paid_until && r.paid_until >= today && r.paid_until <= monthEnd,
    monthly: r.cycle === "monthly",
    yearly: r.cycle === "yearly",
    nodate: !r.paid_until,
    paused: !!r.suspended,
  })[k];
  const shown = rows.filter((r) => is(r, filter)).filter((r) => !q || `${r.name} ${r.area} ${r.owner_phone} ${r.plan_name}`.toLowerCase().includes(q.toLowerCase()));

  const ledger = useMemo(() => rows.flatMap((r) => r.payments.map((p) => ({ ...p, shop: r.name })))
    .sort((a, b) => b.paid_on.localeCompare(a.paid_on) || (b.invoice_seq || 0) - (a.invoice_seq || 0)), [rows]);
  const months = [...new Set([today.slice(0, 7), ...ledger.map((p) => p.paid_on.slice(0, 7))])].filter(Boolean).sort().reverse();
  const monthPays = ledger.filter((p) => month === "all" || p.paid_on.slice(0, 7) === month).filter((p) => !q || p.shop.toLowerCase().includes(q.toLowerCase()));
  const monthTotal = monthPays.reduce((n, p) => n + p.amount, 0);

  const statusOf = (r) => {
    if (r.suspended) return <Badge tone="gray">Paused</Badge>;
    if (r.left === null) return <Badge tone="gray">No plan date</Badge>;
    if (r.left < 0) return <Badge tone="red">{whenText(r.left).replace("ended", "Overdue,")}</Badge>;
    if (r.left <= 5) return <Badge tone="amber">Due {r.left === 0 ? "today" : r.left === 1 ? "tomorrow" : `in ${r.left} days`}</Badge>;
    return <Badge tone="green">Paid</Badge>;
  };

  const exportShops = () => downloadCsv(`paytoken-who-pays-what-${today}.csv`, [
    ["name", "Shop"], ["area", "Area"], ["owner_phone", "Phone"], ["plan_name", "Plan"], ["cycle", "Pays"], ["plan_amount", "Price ₹"], ["perMonth", "Per month ₹"],
    ["paid_until", "Paid until"], [(r) => (r.last ? r.last.paid_on : ""), "Last payment"], [(r) => (r.last ? r.last.amount : ""), "Last amount ₹"],
    ["total_paid", "Total received ₹"], [(r) => (r.setupPaid ? "Yes" : "No"), "Setup fee paid"],
  ], shown);
  const exportLedger = () => downloadCsv(`paytoken-payments-${month}.csv`, [
    ["paid_on", "Date"], [(p) => (p.invoice_seq ? invoiceNo(p) : ""), "Invoice"], ["shop", "Shop"], [(p) => PAYMENT_KINDS[p.kind] || "Plan", "For"],
    ["method", "Paid by"], ["note", "Note"], ["amount", "Amount ₹"],
  ], monthPays);

  return (
    <AdminShell title="Payments" subtitle="Who pays what, when it's due, and every rupee received."
      actions={<button className="ad-btn" onClick={tab === "shops" ? exportShops : exportLedger} disabled={!data}><Download size={16} /> Export</button>}>
      {error && <Notice tone="error">{error}</Notice>}
      {!data && !error && <p className="ad-muted">Loading…</p>}
      {data && (
        <>
          <div className="ad-stats">
            <Stat icon={Wallet} label="Received this month" value={rupees(stats.received)} tone="green" hint={monthName(today.slice(0, 7))} />
            <Stat icon={Repeat} label="Monthly income" value={rupees(stats.monthlyIncome)} hint="Paying shops (yearly plans ÷ 12)" />
            <Stat icon={CalendarClock} label="Still due this month" value={rupees(stats.dueThisMonth.reduce((n, r) => n + (r.plan_amount || 0), 0))} hint={`${stats.dueThisMonth.length} shop${stats.dueThisMonth.length === 1 ? "" : "s"} renew before ${niceDate(monthEnd)}`} />
            <Stat icon={AlertTriangle} label="Overdue" value={rupees(stats.overdue.reduce((n, r) => n + (r.plan_amount || 0), 0))} hint={`${stats.overdue.length} shop${stats.overdue.length === 1 ? "" : "s"} not paid`} tone={stats.overdue.length ? "red" : undefined} />
          </div>

          <PlanUpiPanel onChange={load} />
          <div className="ad-toolbar">
            <div className="ad-seg" role="tablist" aria-label="View">
              <button type="button" role="tab" aria-pressed={tab === "shops"} onClick={() => setTab("shops")}>Who pays what</button>
              <button type="button" role="tab" aria-pressed={tab === "ledger"} onClick={() => setTab("ledger")}>All payments</button>
            </div>
            <label className="ad-search"><Search size={16} /><input type="search" placeholder="Search shop" value={q} onChange={(e) => setQ(e.target.value)} /></label>
          </div>

          {tab === "shops" ? (
            <>
              <div className="ad-seg" role="group" aria-label="Filter" style={{ marginBottom: 12 }}>
                {FILTERS.map(([k, l]) => <button key={k} type="button" aria-pressed={filter === k} onClick={() => setFilter(k)}>{l} ({rows.filter((r) => is(r, k)).length})</button>)}
              </div>
              <Panel title={`${shown.length} shop${shown.length === 1 ? "" : "s"}`} icon={IndianRupee}>
                {shown.length === 0 ? <Empty icon={IndianRupee} title="No shops here">Add clients on the Clients page and set their plan.</Empty> : (
                  <>
                  <ul className="ad-pay-cards">
                    {shown.map((r) => (
                      <li key={r.id}>
                        <div className="ad-row-head"><strong>{r.name}</strong>{statusOf(r)}</div>
                        <div className="ad-pay-line"><span>{r.plan_name || "No plan"}</span><strong>{r.plan_amount ? `${rupees(r.plan_amount)}/${r.cycle === "yearly" ? "year" : "month"}` : "—"}</strong></div>
                        <div className="ad-pay-line"><span>Next due</span><span>{r.paid_until ? niceDate(r.paid_until) : "—"}</span></div>
                        <div className="ad-pay-line"><span>Last paid</span><span>{r.last ? `${rupees(r.last.amount)} · ${niceDate(r.last.paid_on)}` : "Nothing yet"}</span></div>
                        <div className="ad-pay-line"><span>Total received</span><span>{rupees(r.total_paid)}</span></div>
                        <div className="ad-actions">
                          <Link className="ad-btn small success" href={`/admin/clients?pay=${r.id}`}><IndianRupee size={14} /> Record payment</Link>
                          {r.owner_phone && r.left !== null && r.left <= 5 && !r.suspended && (
                            <a className="ad-btn small whatsapp" href={waTo(r.owner_phone, renewalMessage(r, process.env.NEXT_PUBLIC_COMPANY_PHONE || ""))} target="_blank" rel="noreferrer"><MessageCircle size={14} /> Remind</a>
                          )}
                        </div>
                      </li>
                    ))}
                  </ul>
                  <div className="ad-pay-wide" style={{ margin: "-14px -16px", overflowX: "auto" }}>
                    <table className="ad-table ad-pay-table">
                      <thead><tr><th>Shop</th><th>Plan</th><th className="num">Price</th><th>Next due</th><th>Last payment</th><th className="num">Total received</th><th></th></tr></thead>
                      <tbody>{shown.map((r) => (
                        <tr key={r.id}>
                          <td><strong>{r.name}</strong><div className="ad-muted" style={{ fontSize: 12 }}>{r.area || "—"}{r.setupPaid ? " · setup paid" : ""}</div></td>
                          <td>{r.plan_name || "—"}</td>
                          <td className="num"><strong>{r.plan_amount ? rupees(r.plan_amount) : "—"}</strong><div className="ad-muted" style={{ fontSize: 12 }}>{r.plan_amount ? `/${r.cycle === "yearly" ? "year" : "month"}` : ""}{r.cycle === "yearly" && r.plan_amount ? ` (${rupees(r.perMonth)}/mo)` : ""}</div></td>
                          <td>{statusOf(r)}<div className="ad-muted" style={{ fontSize: 12, marginTop: 2 }}>{r.paid_until ? niceDate(r.paid_until) : ""}</div></td>
                          <td>{r.last ? <>{rupees(r.last.amount)} · {r.last.method}<div className="ad-muted" style={{ fontSize: 12 }}>{niceDate(r.last.paid_on)}</div></> : <span className="ad-muted">Nothing yet</span>}</td>
                          <td className="num">{rupees(r.total_paid)}<div className="ad-muted" style={{ fontSize: 12 }}>{r.payments.length} payment{r.payments.length === 1 ? "" : "s"}</div></td>
                          <td><span className="ad-actions" style={{ flexWrap: "nowrap", justifyContent: "flex-end" }}>
                            <Link className="ad-btn small success" href={`/admin/clients?pay=${r.id}`}><IndianRupee size={14} /> Record</Link>
                            {r.owner_phone && r.left !== null && r.left <= 5 && !r.suspended && (
                              <a className="ad-btn small whatsapp" href={waTo(r.owner_phone, renewalMessage(r, process.env.NEXT_PUBLIC_COMPANY_PHONE || ""))} target="_blank" rel="noreferrer"><MessageCircle size={14} /> Remind</a>
                            )}
                          </span></td>
                        </tr>
                      ))}</tbody>
                    </table>
                  </div>
                  </>
                )}
              </Panel>
            </>
          ) : (
            <Panel title={`${month === "all" ? "All time" : monthName(month)} · ${rupees(monthTotal)} from ${monthPays.length} payment${monthPays.length === 1 ? "" : "s"}`} icon={ReceiptText}
              actions={<select className="ad-select" value={month} onChange={(e) => setMonth(e.target.value)} aria-label="Month">
                {months.map((m) => <option key={m} value={m}>{monthName(m)}</option>)}<option value="all">All time</option></select>}>
              {monthPays.length === 0 ? <Empty icon={ReceiptText} title="No payments">Payments you record on a client show up here with their invoice.</Empty> : (
                <div style={{ margin: "-14px -16px", overflowX: "auto" }}>
                  <table className="ad-table">
                    <thead><tr><th>Date</th><th>Invoice</th><th>Shop</th><th>For</th><th>Paid by</th><th className="num">Amount</th><th></th></tr></thead>
                    <tbody>{monthPays.map((p) => (
                      <tr key={p.id}>
                        <td style={{ whiteSpace: "nowrap" }}>{niceDate(p.paid_on)}</td>
                        <td style={{ whiteSpace: "nowrap" }}>{p.invoice_seq ? invoiceNo(p) : "—"}</td>
                        <td><strong>{p.shop}</strong>{p.note ? <div className="ad-muted" style={{ fontSize: 12 }}>{p.note}</div> : null}</td>
                        <td>{PAYMENT_KINDS[p.kind] || "Plan"}{p.period_to ? <div className="ad-muted" style={{ fontSize: 12 }}>until {niceDate(p.period_to)}</div> : null}</td>
                        <td>{p.method}</td>
                        <td className="num"><strong>{rupees(p.amount)}</strong></td>
                        <td>{p.invoice_seq ? <button className="ad-btn small" onClick={() => getInvoice(p.id).catch((e) => setError(e.message))}><FileText size={14} /> PDF</button> : null}</td>
                      </tr>
                    ))}
                      <tr className="ad-total"><td colSpan={5}><strong>Total</strong></td><td className="num"><strong>{rupees(monthTotal)}</strong></td><td></td></tr>
                    </tbody>
                  </table>
                </div>
              )}
            </Panel>
          )}
        </>
      )}
    </AdminShell>
  );
}
