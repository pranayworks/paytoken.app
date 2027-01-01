"use client";
import { useCallback, useEffect, useState } from "react";
import { Plus, Download, Search, Store, IndianRupee, AlertTriangle, Wallet, X } from "lucide-react";
import AdminShell from "@/components/admin/AdminShell";
import AddClient from "@/components/admin/AddClient";
import ClientCard, { clientState, STATE, idleInfo } from "@/components/admin/ClientCard";
import { Panel, Empty, Notice, Toast, Stat } from "@/components/admin/ui";
import { useAdminApi } from "@/components/admin/useAdminApi";
import { useOwner } from "@/components/owner/useOwner";
import { rupees } from "@/lib/format";
import { typeLabel } from "@/lib/businessTypes";
import { downloadCsv } from "@/lib/csv";
import { monthlyValue } from "@/lib/plans";

// "All" leaves out deleted shops; they have their own filter.
const FILTERS = [["all", "All"], ["active", "Active"], ["due", "Renews soon"], ["overdue", "Overdue"], ["idle", "Not using"], ["paused", "Paused"], ["none", "No plan date"],
  ["live", "Live payments"], ["test", "Test payments"], ["paydown", "Payments down"], ["kyc", "Verify owner"], ["unverified", "Not verified"], ["deleted", "Deleted"]];

// Every client shop: plan, payments, pause/resume, login links and payout accounts.
export default function ClientsPage() {
  const user = useOwner();
  const api = useAdminApi("/api/admin/clients");
  const plansApi = useAdminApi("/api/admin/plans");
  const [plans, setPlans] = useState([]);
  useEffect(() => { if (user) plansApi("GET").then((r) => r.ok && setPlans(r.plans)); }, [user, plansApi]);
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  const [msg, setMsg] = useState(null);
  const closeMsg = useCallback(() => setMsg(null), []);
  const [filter, setFilter] = useState("all");
  const [q, setQ] = useState("");
  const [adding, setAdding] = useState(false);
  const [payFor, setPayFor] = useState("");
  useEffect(() => {
    const want = new URLSearchParams(window.location.search).get("filter");
    if (want && FILTERS.some(([k]) => k === want)) setFilter(want); // from the bell: "Owner verification to check"
    const id = new URLSearchParams(window.location.search).get("pay");
    if (id) { setPayFor(id); setFilter("all"); }
  }, []);

  const load = useCallback(async () => {
    const r = await api("GET");
    if (r.status === 403) return setError("This page is only for the Paytoken team. Add your account ID to PLATFORM_ADMIN_IDS in Vercel.");
    if (!r.ok) return setError(r.error || "Could not load clients.");
    setData(r);
  }, [api]);
  useEffect(() => { if (user) load(); }, [user, load]);

  const sandboxSplit = async () => {
    if (!confirm("Turn on Easy Split in Cashfree test mode? Do this only once: each press adds two sample vendors in Cashfree.")) return;
    const r = await api("POST", { action: "sandboxSplit" });
    setMsg(r.ok ? { tone: "ok", text: "Easy Split is turning on in test mode. Wait a few minutes, then add a shop's payout account." } : { tone: "error", text: r.error || "Could not turn on Easy Split." });
  };

  const everyone = data?.clients || [];
  const clients = everyone.filter((c) => clientState(c) !== "deleted"); // stats and "All" count only real shops
  const is = (c, k) => {
    const st = clientState(c);
    if (k === "deleted") return st === "deleted";
    if (st === "deleted") return false;
    if (k === "all") return true;
    if (k === "idle") return !!idleInfo(c);
    if (k === "live") return c.payment_mode === "cashfree";
    if (k === "test") return c.payment_mode !== "cashfree";
    if (k === "paydown") return c.gateway?.status === "down";
    if (k === "kyc") return c.kyc?.status === "pending";
    if (k === "unverified") return !c.team_shop && !c.is_demo && c.kyc?.status !== "approved";
    return st === k;
  };
  const count = (k) => everyone.filter((c) => is(c, k)).length;
  const shown = everyone
    .filter((c) => is(c, filter))
    .filter((c) => !payFor || c.id === payFor)
    .filter((c) => !q || `${c.name} ${c.area} ${c.owner_email} ${c.owner_phone} ${c.slug} ${c.admin_note || ""}`.toLowerCase().includes(q.toLowerCase()));
  const monthly = clients.filter((c) => ["active", "due"].includes(clientState(c))).reduce((n, c) => n + monthlyValue(c.plan_amount, c.billing_cycle), 0);
  const received = everyone.reduce((n, c) => n + c.total_paid, 0); // money from deleted shops was still received

  const exportCsv = () => downloadCsv(`paytoken-clients-${data.today}.csv`, [
    ["name", "Shop"], [(c) => typeLabel(c.business_type), "Type"], ["area", "Area"], ["owner_email", "Owner email"], ["owner_phone", "Owner phone"],
    ["plan_name", "Plan"], ["plan_amount", "Plan ₹"], ["paid_until", "Paid until"], [(c) => STATE[clientState(c)][0], "Status"], ["total_paid", "Received ₹"],
    ["payment_mode", "Payments"], ["slug", "Short link"],
  ], shown);

  return (
    <AdminShell title="Clients" subtitle="Every shop using Paytoken, their plan and payments."
      actions={<>
        <button className="ad-btn" onClick={exportCsv} disabled={!shown.length}><Download size={16} /> Export</button>
        <button className="ad-btn primary" onClick={() => setAdding((v) => !v)}>{adding ? <X size={16} /> : <Plus size={16} />} {adding ? "Close" : "New client"}</button>
      </>}>
      {error && <Notice tone="error">{error}</Notice>}
      <Toast msg={msg} onClose={closeMsg} />
      {!data && !error && <p className="ad-muted">Loading…</p>}
      {data && (
        <>
          {data.cashfree && data.cashfreeEnv !== "production" && (
            <Notice tone="warn">
              Cashfree is in <b>test mode</b> (sandbox). Shops set to Cashfree take test payments only. No real money moves.{" "}
              <button className="ad-btn small" onClick={sandboxSplit}>Turn on Easy Split for testing</button>
            </Notice>
          )}
          {clients.some((c) => c.gateway?.status === "down") && (
            <Notice tone="error">
              ⚠ Online payments are OFF at {clients.filter((c) => c.gateway?.status === "down").map((c) => c.name).join(", ")}. Customers there are paying at the counter. Open the shop below to see why.
            </Notice>
          )}
          <div className="ad-stats">
            <Stat icon={Store} label="Shops" value={clients.length} hint={`${count("active") + count("due")} active`} tone="green" />
            <Stat icon={IndianRupee} label="Monthly income" value={rupees(monthly)} hint="Active shops (yearly plans ÷ 12)" />
            <Stat icon={Wallet} label="Received so far" value={rupees(received)} />
            <Stat icon={AlertTriangle} label="Overdue" value={count("overdue")} hint={`${count("due")} renew soon · ${count("paused")} paused`} tone={count("overdue") ? "red" : undefined} />
          </div>
          {adding && <AddClient api={api} onDone={load} close={() => setAdding(false)} plans={plans} />}
          <div className="ad-toolbar">
            <label className="ad-search"><Search size={16} /><input type="search" placeholder="Search shop, area, email, phone or link" value={q} onChange={(e) => setQ(e.target.value)} /></label>
            <div className="ad-seg" role="group" aria-label="Filter">
              {FILTERS.filter(([k]) => ["all", "active"].includes(k) || count(k) > 0 || filter === k).map(([k, l]) => <button key={k} type="button" aria-pressed={filter === k} onClick={() => setFilter(k)}>{l} ({count(k)})</button>)}
            </div>
          </div>
          <Panel title={`${shown.length} client${shown.length === 1 ? "" : "s"}`} icon={Store}>
            <div style={{ margin: "-14px -16px" }}>
              {shown.length === 0 ? <Empty icon={Store} title="No clients here">Use “New client” to create a shop and send the owner their login.</Empty>
                : shown.map((c) => <ClientCard key={c.id} c={c} api={api} reload={load} cashfree={data.cashfree} cashfreeEnv={data.cashfreeEnv} agreementVersion={data.agreementVersion} notify={setMsg} startPanel={c.id === payFor ? "pay" : ""} contact={process.env.NEXT_PUBLIC_COMPANY_PHONE || ""} plans={plans} />)}
              {payFor && <div style={{ padding: 12 }}><button className="ad-btn" onClick={() => { setPayFor(""); window.history.replaceState(null, "", "/admin/clients"); }}>Show all clients</button></div>}
            </div>
          </Panel>
        </>
      )}
    </AdminShell>
  );
}
