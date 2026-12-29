"use client";
import PasswordInput from "@/components/PasswordInput";
import { useEffect, useState } from "react";
import { IndianRupee, Pause, Play, KeyRound, Pencil, Landmark, ExternalLink, MessageCircle, RefreshCw, MapPin, Mail, Phone, ChevronDown, ChevronUp, FileText, Share2, BellRing, History, TrendingUp, TrendingDown, Repeat, Copy, XCircle, Trash2, SlidersHorizontal, LogOut, ShieldCheck } from "lucide-react";
import { BUSINESS_TYPES, TYPE_KEYS, typeLabel } from "@/lib/businessTypes";
import { planState, indiaToday } from "@/lib/dates";
import { rupees } from "@/lib/format";
import { slugify } from "@/lib/slug";
import { Badge } from "./ui";
import { welcomeMessage, waTo } from "./welcome";
import { getInvoice } from "./invoice";
import { useAdminApi } from "./useAdminApi";
import { daysLeft, renewalMessage, checkInMessage, idleDays, invoiceNo, whenText } from "@/lib/renewal";
import { PAYMENT_KINDS, planOf, planPrice } from "@/lib/plans";
import PlanPicker from "./PlanPicker";
import { FEATURES, FEATURE_KEYS } from "@/lib/features";
import { isDeletedShop, deletedWas } from "@/lib/deletedShop";
import { ID_TYPES } from "@/lib/kyc";

const fmtDate = (d) => (d ? new Date(`${d}T12:00:00+05:30`).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" }) : "—");
export const STATE = {
  paused: ["Paused", "gray"], overdue: ["Overdue", "red"], due: ["Renews soon", "amber"], active: ["Active", "green"], none: ["No plan date", "gray"], deleted: ["Data deleted", "gray"],
};
export const clientState = (c) => (isDeletedShop(c) ? "deleted" : c.suspended ? "paused" : planState(c.paid_until));

// "Not using": a running client with no real QR order for 3+ days (or none at all after its first 3 days).
export function idleInfo(c) {
  if (c.suspended || !c.usage || isDeletedShop(c)) return null;
  const idle = idleDays(c.usage.last_order_at);
  const ageDays = (Date.now() - Date.parse(c.created_at)) / 86400000;
  if (idle === null) return ageDays >= 3 ? { days: null } : null;
  return idle >= 3 ? { days: idle } : null;
}

function Usage({ u }) {
  if (!u) return null;
  const max = Math.max(1, ...(u.daily || []));
  const diff = u.orders_7 - u.orders_prev_7;
  const last = u.last_order_at ? new Date(u.last_order_at) : null;
  return (
    <div className="ad-usage">
      <span><b>{u.orders_7}</b> orders · <b>{rupees(u.revenue_7)}</b> last 7 days</span>
      {(u.orders_7 > 0 || u.orders_prev_7 > 0) && (
        <span className={`ad-trend ${diff >= 0 ? "up" : "down"}`}>{diff >= 0 ? <TrendingUp size={13} /> : <TrendingDown size={13} />} {diff >= 0 ? "+" : ""}{diff} vs week before</span>
      )}
      <span>{rupees(u.revenue_30)} in 30 days</span>
      <span title="QR orders per day, last 14 days" className="ad-spark" aria-hidden="true">{(u.daily || []).map((n, i) => <i key={i} className={n ? "" : "zero"} style={{ height: `${Math.max(8, (n / max) * 100)}%` }} />)}</span>
      <span>Last order: {last ? last.toLocaleDateString("en-IN", { day: "numeric", month: "short" }) : "never"}</span>
    </div>
  );
}

// Easy Split (Paytoken splits each payment to the shop's bank) is switched off: Cashfree doesn't offer it to a sole
// proprietor. Each shop connects its OWN Cashfree in Settings → Online payments instead. Set NEXT_PUBLIC_EASY_SPLIT=on
// in Vercel to bring the old "Payout account" back (after Paytoken is registered as a company).
const EASY_SPLIT = process.env.NEXT_PUBLIC_EASY_SPLIT === "on";

// One client: plan, payments, links, pause/resume, edit.
// What to tell the owner when their own Cashfree account stops (they see the same steps in Settings → Online payments).
const GW_ISSUE = {
  keys: "Cashfree did not accept the shop's saved keys: ask the owner to copy the LIVE keys again and paste them in Settings → Online payments.",
  account: "Cashfree has put the shop's account on hold (KYC, not live yet, or a check): the owner must call Cashfree support. Only Cashfree can fix it.",
  cashfree: "Cashfree is not responding. It comes back on its own.",
  whitelist: "Cashfree is blocking the Paytoken website: in the shop's Cashfree dashboard → Developers → Whitelisting, add paytoken-app.vercel.app.",
  upi: "UPI is not switched on in the shop's Cashfree account: the owner must ask Cashfree support to enable UPI.",
};
const CHECK_STEP = { keys: "Keys accepted", orders: "Can take payments (live, KYC, website allowed)", upi: "UPI switched on" };
const checkText = (r) => r?.check?.steps ? Object.keys(CHECK_STEP).map((k) => { const st = r.check.steps.find((x) => x.key === k); return `${st ? (st.ok ? "✅" : "❌") : "⏸️"} ${CHECK_STEP[k]}${st && !st.ok && st.detail ? ` (Cashfree: "${st.detail}")` : ""}`; }).join("  ·  ") : "";
function moneyTo(c) {
  if (c.gateway) return `Shop's own Cashfree (${c.gateway.client_id}) · ${c.gateway.status === "ok" ? "working ✓" : "NOT WORKING"}`;
  if (c.cf_vendor_id) return `Shop's account ••${c.payout_last4} · ${c.cf_vendor_status || "pending"} · ${Number(c.split_percent)}% (Easy Split)`;
  if (c.team_shop) return "Paytoken's own Cashfree account (your demo shop)";
  return "Not set up yet: use \"Connect Cashfree\" below (or the owner does it in Settings → Online payments)";
}

export default function ClientCard({ c, api, reload, cashfree, cashfreeEnv = "sandbox", agreementVersion = "", notify, startPanel = "", contact = "", plans = [] }) {
  const [panel, setPanel] = useState(startPanel); // "" | pay | edit | bank | history | log
  const [busy, setBusy] = useState(false);
  const state = clientState(c);
  const base = (process.env.NEXT_PUBLIC_SITE_URL || (typeof window !== "undefined" ? window.location.origin : "")).replace(/\/+$/, "");
  const menuUrl = c.slug ? `${base}/${c.slug}` : `${base}/s/${c.id}`;
  const toggle = (p) => setPanel(panel === p ? "" : p);

  const act = async (body, ok) => {
    setBusy(true);
    notify({ tone: "info", text: "Working…" }); // shows at once, before the server answers
    const r = await api("POST", { shopId: c.id, ...body });
    setBusy(false);
    if (!r.ok) { notify({ tone: "error", text: r.error || "Something went wrong" }); return null; }
    notify({ tone: "ok", text: ok ? ok(r) : "Done." });
    reload();
    return r;
  };

  const sendLink = async () => {
    const r = await act({ action: "link" });
    if (!r) return;
    window.open(waTo(c.owner_phone, welcomeMessage({ shopName: c.name, ownerName: c.owner_name, email: c.owner_email, link: r.link, menuUrl })), "_blank", "noopener");
    notify({ tone: "ok", text: `New login link for ${c.name} opened in WhatsApp.` });
  };

  const remind = async () => {
    window.open(waTo(c.owner_phone, renewalMessage(c, contact)), "_blank", "noopener");
    await act({ action: "reminded" }, () => `Reminder for ${c.name} marked as sent.`);
  };
  const invoice = async (p, share) => {
    try { await getInvoice(p.id, { share }); } catch (e) { notify({ tone: "error", text: e.message }); }
  };
  const days = daysLeft(c.paid_until);
  const remindedNow = c.renewal_reminded_for && c.renewal_reminded_for === c.paid_until;
  const idle = idleInfo(c);

  const [label, tone] = STATE[state];
  const paymentsTable = panel === "history" && (
    <div className="ad-sub-panel" style={{ padding: 0 }}>
      <table className="ad-table"><thead><tr><th>Invoice</th><th>Date</th><th>Method</th><th>Note</th><th className="num">Amount</th><th></th></tr></thead>
        <tbody>{c.payments.map((p) => (
          <tr key={p.id}><td>{p.invoice_seq ? invoiceNo(p) : "—"}</td><td>{fmtDate(p.paid_on)}</td><td>{PAYMENT_KINDS[p.kind] || "Plan"} · {p.method}</td><td className="ad-muted">{p.note || "—"}</td><td className="num">{rupees(p.amount)}</td>
            <td><span className="ad-actions" style={{ flexWrap: "nowrap" }}>
              <button className="ad-btn small" onClick={() => invoice(p, false)} aria-label={`Download invoice for ${fmtDate(p.paid_on)}`}><FileText size={14} /> PDF</button>
              <button className="ad-btn small whatsapp" onClick={() => invoice(p, true)} aria-label={`Share invoice for ${fmtDate(p.paid_on)}`}><Share2 size={14} /> Share</button>
            </span></td></tr>
        ))}</tbody></table>
    </div>
  );

  // Data deleted: a small record only (invoices and the signed agreement must be kept). Nothing can be changed.
  if (state === "deleted") {
    const was = deletedWas(c);
    return (
      <div className="ad-row ad-row-deleted">
        <div className="ad-row-head">
          <div>
            <div className="ad-row-title"><Trash2 size={15} /> {was ? `${was} (deleted)` : "Deleted shop"}</div>
            <div className="ad-row-sub">{(c.admin_note || "").replace(/ · was ".*"$/, "")} · {c.payments.length ? `${c.payments.length} invoice${c.payments.length === 1 ? "" : "s"} kept (${rupees(c.total_paid)})` : "no invoices"}{c.agreement ? " · agreement kept" : ""}</div>
          </div>
          <Badge tone={tone}>{label}</Badge>
        </div>
        <div className="ad-actions">
          {c.payments.length > 0 && <button className="ad-btn small" onClick={() => toggle("history")}>{panel === "history" ? <ChevronUp size={14} /> : <ChevronDown size={14} />} Payments &amp; invoices ({c.payments.length})</button>}
          <button className="ad-btn small" onClick={() => toggle("log")}><History size={14} /> History</button>
        </div>
        {panel === "log" && <ClientLog id={c.id} />}
        {paymentsTable}
      </div>
    );
  }

  return (
    <div className="ad-row">
      <div className="ad-row-head">
        <div>
          <div className="ad-row-title">{c.name}</div>
          <div className="ad-row-sub">
            <span>{typeLabel(c.business_type)}</span>
            {c.area && <span><MapPin size={13} /> {c.area}</span>}
            {c.owner_email && <span><Mail size={13} /> {c.owner_email}</span>}
            {c.owner_phone && <span><Phone size={13} /> {c.owner_phone}</span>}
          </div>
        </div>
        <div className="ad-actions">
          <Badge tone={c.payment_mode === "test" ? "gray" : "blue"}>{c.payment_mode === "test" ? "Test payments" : cashfreeEnv === "production" ? "Live payments" : "Cashfree test"}</Badge>
          {c.suspended && c.auto_paused_at && <Badge tone="red">Paused automatically: plan unpaid</Badge>}
          {idle && <Badge tone="red">{idle.days === null ? "No QR orders yet" : `Not used for ${idle.days} days`}</Badge>}
          <Badge tone={tone}>{label}</Badge>
        </div>
      </div>

      <dl className="ad-facts">
        <div><dt>Plan</dt><dd>{c.plan_name || "—"}{c.plan_amount ? ` · ${rupees(c.plan_amount)}/${c.billing_cycle === "yearly" ? "year" : "month"}` : ""}</dd></div>
        <div><dt>Features</dt><dd>{Array.isArray(c.features) && c.features.length < FEATURE_KEYS.length
          ? (c.features.length
            ? <span className="ad-feat" title={c.features.map((k) => FEATURES[k]?.label.split(" (")[0]).join(", ")}>{c.features.length} of {FEATURE_KEYS.length} <small>{c.features.slice(0, 2).map((k) => FEATURES[k]?.label.split(" (")[0]).join(", ")}{c.features.length > 2 ? ` +${c.features.length - 2}` : ""}</small></span>
            : "Core only")
          : "All features"}</dd></div>
        <div><dt>Paid until</dt><dd>{fmtDate(c.paid_until)}</dd></div>
        <div><dt>Received so far</dt><dd>{rupees(c.total_paid)}</dd></div>
        {"autopay_status" in c && <div><dt>AutoPay</dt><dd><AutopayChip c={c} /></dd></div>}
        <div><dt>Shop agreement</dt><dd>{c.agreement ? `Agreed by ${c.agreement.signer_name} on ${new Date(c.agreement.accepted_at).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" })}${agreementVersion && c.agreement.version !== agreementVersion ? " (older version: asked again at next login)" : ""}` : "Not agreed yet (asked at the owner's first login)"}</dd></div>
        <div><dt>Owner verification</dt><dd><KycChip k={c.kyc} /></dd></div>
        <div><dt>Customer money goes to</dt><dd>{moneyTo(c)}</dd></div>
        <div><dt>Short link</dt><dd><a href={menuUrl} target="_blank" rel="noreferrer">{menuUrl.replace(/^https?:\/\//, "")}</a></dd></div>
      </dl>
      {c.gateway?.status === "down" && (
        <div className="ad-notice tone-error" role="alert">
          ⚠ Online payments are OFF since {new Date(c.gateway.down_since || c.gateway.checked_at).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}. {GW_ISSUE[c.gateway.issue] || GW_ISSUE.cashfree}{c.gateway.detail ? ` Cashfree said: "${c.gateway.detail}".` : ""} Customers are paying at the counter.
        </div>
      )}
      <Usage u={c.usage} />
      {(state === "due" || state === "overdue") && (
        <div className="ad-notice tone-warn" style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
          <span style={{ flex: 1 }}>Plan {whenText(days)}. {remindedNow ? `Reminded ${new Date(c.renewal_reminded_at).toLocaleDateString("en-IN", { day: "numeric", month: "short" })} (${c.renewal_reminded_by}).` : "Not reminded yet."}</span>
          {c.owner_phone && <button className="ad-btn small whatsapp" disabled={busy} onClick={remind}><BellRing size={14} /> Send reminder</button>}
        </div>
      )}
      {c.admin_note && <p className="ad-muted" style={{ margin: 0, fontSize: 14 }}>{c.admin_note}</p>}

      <div className="ad-actions">
        <button className="ad-btn small success" onClick={() => toggle("pay")}><IndianRupee size={14} /> Record payment</button>
        {c.suspended
          ? <button className="ad-btn small" disabled={busy} onClick={() => act({ action: "resume" }, () => `${c.name} resumed.`)}><Play size={14} /> Resume</button>
          : <button className="ad-btn small" disabled={busy} onClick={() => confirm(`Pause ${c.name}? Customers won't be able to order by QR until you resume.`) && act({ action: "pause" }, () => `${c.name} paused.`)}><Pause size={14} /> Pause</button>}
        <button className="ad-btn small" disabled={busy || !c.owner_email} onClick={sendLink}><KeyRound size={14} /> Login link</button>
        <button className="ad-btn small" onClick={() => toggle("edit")}><Pencil size={14} /> Edit</button>
        {!c.team_shop && <button className={`ad-btn small${c.gateway?.status === "ok" ? "" : " primary"}`} onClick={() => toggle("gateway")}><Landmark size={14} /> {c.gateway ? "Cashfree keys" : "Connect Cashfree"}</button>}
        {(EASY_SPLIT || c.cf_vendor_id) && <button className="ad-btn small" onClick={() => toggle("bank")}><Landmark size={14} /> Payout account</button>}
        <button className="ad-btn small" onClick={() => toggle("autopay")}><Repeat size={14} /> AutoPay</button>
        <a className="ad-btn small" href={menuUrl} target="_blank" rel="noreferrer"><ExternalLink size={14} /> Menu</a>
        <a className="ad-btn small" href={`/poster/${c.slug || c.id}`} target="_blank" rel="noreferrer"><FileText size={14} /> QR poster</a>
        {c.owner_phone && <a className="ad-btn small whatsapp" href={waTo(c.owner_phone, idle ? checkInMessage(c, idle.days) : `Hi ${c.name}, this is Paytoken.`)} target="_blank" rel="noreferrer"><MessageCircle size={14} /> {idle ? "Check in" : "WhatsApp"}</a>}
          {c.payments.length > 0 && <button className="ad-btn small" onClick={() => toggle("history")}>{panel === "history" ? <ChevronUp size={14} /> : <ChevronDown size={14} />} Payments &amp; invoices ({c.payments.length})</button>}
        <button className="ad-btn small" onClick={() => toggle("log")}><History size={14} /> History</button>
        <button className={`ad-btn small${c.kyc?.status === "pending" ? " primary" : ""}`} onClick={() => toggle("kyc")}><ShieldCheck size={14} /> Verification</button>
        <button className="ad-btn small" onClick={() => toggle("controls")}><SlidersHorizontal size={14} /> Controls</button>
        <button className="ad-btn small" onClick={() => toggle("leave")}><LogOut size={14} /> Shop leaving</button>
        <button className="ad-btn small danger" onClick={() => toggle("purge")}><Trash2 size={14} /> Delete data</button>
      </div>
      {panel === "kyc" && <KycPanel c={c} notify={notify} reload={reload} />}
      {panel === "controls" && <ControlsPanel c={c} notify={notify} />}
      {panel === "leave" && <LeavePanel c={c} notify={notify} reload={reload} openPanel={setPanel} />}
      {panel === "purge" && <PurgePanel c={c} notify={notify} reload={reload} onClose={() => setPanel("")} />}

      {panel === "pay" && <PaymentPanel c={c} act={act} busy={busy} close={() => setPanel("")} invoice={invoice} plans={plans} />}
      {panel === "log" && <ClientLog id={c.id} />}
      {panel === "edit" && <EditPanel c={c} act={act} busy={busy} close={() => setPanel("")} plans={plans} cashfreeEnv={cashfreeEnv} />}
      {panel === "gateway" && <GatewayPanel c={c} act={act} busy={busy} close={() => setPanel("")} />}
      {panel === "bank" && <BankPanel c={c} act={act} busy={busy} cashfree={cashfree} />}
      {panel === "autopay" && <AutopayPanel c={c} act={act} busy={busy} cashfree={cashfree} base={base} notify={notify} />}
      {paymentsTable}
    </div>
  );
}

// The shop's own Cashfree keys, entered by the team during setup (the owner can also do it in Settings → Online payments).
// Cashfree checks the keys before they're saved; the secret is stored locked and never shown again.
function GatewayPanel({ c, act, busy, close }) {
  const [f, setF] = useState({ clientId: "", clientSecret: "" });
  const save = async (e) => {
    e.preventDefault();
    const r = await act({ action: "gateway", clientId: f.clientId.trim(), clientSecret: f.clientSecret.trim() }, (res) => res.check && !res.check.ok ? `Keys saved for ${c.name}, but Cashfree can't take UPI yet. ${checkText(res)}` : `Cashfree connected and checked for ${c.name} ✓ ${checkText(res)}. Now set Payments to Live in Edit.`);
    if (r) { setF({ clientId: "", clientSecret: "" }); close(); }
  };
  return (
    <form onSubmit={save} className="ad-form ad-sub-panel" autoComplete="off">
      <p className="full ad-muted" style={{ margin: 0 }}>
        {c.gateway ? <>Connected: <b>{c.gateway.client_id}</b> · {c.gateway.status === "ok" ? "working ✓" : "NOT WORKING"}. Paste new keys below only to replace them.</>
          : <>Customer money goes straight to the shop&apos;s own Cashfree account. In the <b>shop&apos;s</b> Cashfree dashboard: Developers → API Keys → <b>Live (Production)</b> → copy App ID and Secret Key.</>}
      </p>
      <label>App ID (Client ID)<input required value={f.clientId} onChange={(e) => setF({ ...f, clientId: e.target.value.trim() })} spellCheck={false} autoComplete="off" /></label>
      <label>Secret Key<PasswordInput required value={f.clientSecret} onChange={(e) => setF({ ...f, clientSecret: e.target.value.trim() })} spellCheck={false} autoComplete="new-password" /></label>
      <div className="ad-form-actions">
        <button className="ad-btn primary" disabled={busy}>{busy ? "Checking with Cashfree…" : "Check & save keys"}</button>
        {c.gateway && <button type="button" className="ad-btn" disabled={busy} onClick={() => act({ action: "gatewayCheck" }, (r) => (r.gateway?.status === "ok" ? `Ready for UPI ✓  ${checkText(r)}` : `NOT ready: ${checkText(r)}`))}>Full payment check</button>}
        <button type="button" className="ad-btn" onClick={close}>Cancel</button>
      </div>
    </form>
  );
}

function PaymentPanel({ c, act, busy, close, invoice, plans }) {
  const yearly = c.billing_cycle === "yearly";
  const plan = planOf(c.plan_name, plans);
  const other = planPrice(plan, yearly ? "monthly" : "yearly");
  const setup = plan?.setup_fee || 0;
  const [f, setF] = useState({ amount: c.plan_amount ? String(c.plan_amount) : "", months: yearly ? "12" : "1", method: "UPI", paidOn: indiaToday(), note: "", kind: "plan" });
  // One-tap choices: this shop's own plan first, then the other cycle and the setup fee.
  const presets = [
    { label: `${yearly ? "Yearly" : "Monthly"} plan · ${rupees(c.plan_amount || 0)}`, amount: c.plan_amount, months: yearly ? 12 : 1, kind: "plan", show: c.plan_amount > 0 },
    { label: `${yearly ? "Monthly" : "Yearly"} · ${rupees(other || 0)}`, amount: other, months: yearly ? 1 : 12, kind: "plan", show: !!other },
    { label: `Setup fee · ${rupees(setup)}`, amount: setup, months: 0, kind: "setup", show: setup > 0 && !c.payments.some((p) => p.kind === "setup") },
  ].filter((p) => p.show);
  const choose = (p) => setF({ ...f, amount: String(p.amount), months: String(p.months), kind: p.kind });
  const submit = async (e) => {
    e.preventDefault();
    const r = await act({ action: "payment", amount: Number(f.amount), months: Number(f.months), method: f.method, paidOn: f.paidOn, note: f.note, kind: f.kind },
      (res) => (res.paidUntil ? `Payment saved. ${c.name} is now paid until ${fmtDate(res.paidUntil)}. Invoice is downloading.` : "Payment saved. Invoice is downloading."));
    if (r) { close(); if (r.paymentId) invoice({ id: r.paymentId }, true); }
  };
  return (
    <form onSubmit={submit} className="ad-form ad-sub-panel">
      {presets.length > 0 && (
        <div className="full ad-presets" role="group" aria-label="Quick choices">
          {presets.map((p) => (
            <button type="button" key={p.label} aria-pressed={f.amount === String(p.amount) && f.kind === p.kind && f.months === String(p.months)} onClick={() => choose(p)}>{p.label}</button>
          ))}
        </div>
      )}
      <label>For<select value={f.kind} onChange={(e) => setF({ ...f, kind: e.target.value, months: e.target.value === "setup" ? "0" : f.months })}>
        {Object.entries(PAYMENT_KINDS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
      <label>Amount received (₹)<input required inputMode="numeric" value={f.amount} onChange={(e) => setF({ ...f, amount: e.target.value.replace(/\D/g, "") })} /></label>
      <label>Extend the plan by<select value={f.months} disabled={f.kind === "setup"} onChange={(e) => setF({ ...f, months: e.target.value })}>
        {[["0", "Don't change the date"], ["1", "1 month"], ["3", "3 months"], ["6", "6 months"], ["12", "12 months"]].map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></label>
      <label>Paid by<select value={f.method} onChange={(e) => setF({ ...f, method: e.target.value })}>{["UPI", "Cash", "Bank transfer", "Other"].map((m) => <option key={m}>{m}</option>)}</select></label>
      <label>Date<input type="date" value={f.paidOn} onChange={(e) => setF({ ...f, paidOn: e.target.value })} /></label>
      <label className="full">Note (optional)<input maxLength={200} value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} placeholder="e.g. UPI ref 4321" /></label>
      <div className="ad-form-actions"><button className="ad-btn primary" disabled={busy}>Save payment</button><button type="button" className="ad-btn" onClick={close}>Cancel</button></div>
    </form>
  );
}

function EditPanel({ c, act, busy, close, plans, cashfreeEnv = "sandbox" }) {
  const live = cashfreeEnv === "production";
  const [f, setF] = useState({
    planKey: c.plan_key !== undefined ? (c.plan_key || planOf(c.plan_name, plans)?.key || "") : undefined, features: Array.isArray(c.features) ? c.features : undefined,
    shopName: c.name || "", area: c.area || "", ownerEmail: c.owner_email || "",
    planName: c.plan_name, planAmount: String(c.plan_amount || ""), billingCycle: c.billing_cycle === "yearly" ? "yearly" : "monthly", paidUntil: c.paid_until || "", ownerPhone: c.owner_phone, ownerName: c.owner_name || "", note: c.admin_note,
    instagram: c.instagram ? `@${c.instagram}` : "",
    businessType: c.business_type, slug: c.slug || "", paymentMode: c.payment_mode === "cashfree" ? "cashfree" : "test", splitPercent: String(Number(c.split_percent)),
  });
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const submit = async (e) => {
    e.preventDefault();
    if (f.paymentMode === "cashfree" && c.payment_mode !== "cashfree" && !confirm(live ? "Switch this shop to LIVE payments? Customers will pay real money." : "Switch this shop to Cashfree TEST payments? Only Cashfree test payments work, no real money.")) return;
    const body = { action: "update", ...f, planAmount: Number(f.planAmount || 0) };
    if (!c.owner_email || c.team_shop || f.ownerEmail === c.owner_email) delete body.ownerEmail;
    if (c.slug) delete body.slug;
    const r = await act(body, () => `${c.name} saved. The owner sees the change when they reload their page.`);
    if (r) close();
  };
  return (
    <form onSubmit={submit} className="ad-form ad-sub-panel">
      <label>Shop name<input required minLength={2} maxLength={80} value={f.shopName} onChange={set("shopName")} /></label>
      <label>Area<input maxLength={100} value={f.area} onChange={set("area")} placeholder="e.g. Ameerpet" /></label>
      <PlanPicker value={f} plans={plans} onChange={(v) => setF({ ...f, ...v })} />
      <label>Paid until<input type="date" value={f.paidUntil} onChange={set("paidUntil")} /></label>
      <label>Owner&apos;s name<input maxLength={80} value={f.ownerName} onChange={(e) => setF({ ...f, ownerName: e.target.value })} /></label>
      {c.owner_email && !c.team_shop && <label>Owner&apos;s email (their login)<input type="email" required value={f.ownerEmail} onChange={set("ownerEmail")} autoCapitalize="none" spellCheck={false} /></label>}
      <label>Owner&apos;s WhatsApp<input inputMode="numeric" value={f.ownerPhone} onChange={(e) => setF({ ...f, ownerPhone: e.target.value.replace(/\D/g, "").slice(0, 10) })} /></label>
      <label>Type of shop<select value={f.businessType} onChange={set("businessType")}>{TYPE_KEYS.map((k) => <option key={k} value={k}>{BUSINESS_TYPES[k].label}</option>)}</select></label>
      {c.slug
        ? <label>Short link (fixed)<input value={c.slug} readOnly disabled title="It's inside the QR on printed posters, so it can't change." /><small className="ad-muted">Inside the printed QR, so it can&apos;t change.</small></label>
        : <label>Short link<input value={f.slug} onChange={(e) => setF({ ...f, slug: slugify(e.target.value) })} placeholder={`${slugify(c.name) || "ravi-tea"} (optional)`} /></label>}
      <label>Payments<select value={f.paymentMode} onChange={set("paymentMode")}><option value="test">Test mode (no real money)</option><option value="cashfree">{live ? "Live (Cashfree)" : "Cashfree test (sandbox)"}</option></select></label>
      {(EASY_SPLIT || c.cf_vendor_id) && <label>Shop&apos;s share of each payment (%)<input inputMode="decimal" value={f.splitPercent} onChange={set("splitPercent")} /></label>}
      {!(EASY_SPLIT || c.cf_vendor_id) && f.paymentMode === "cashfree" && !c.team_shop && c.gateway?.status !== "ok" && (
        <p className="full ad-notice tone-warn" style={{ margin: 0 }}>Live payments need the shop&apos;s own Cashfree first: use &quot;Connect Cashfree&quot; on this card (or the owner pastes their keys in Settings → Online payments). Until then, keep Test mode.</p>
      )}
      {"instagram" in c && <label>Shop&apos;s Instagram<input value={f.instagram} onChange={set("instagram")} placeholder="@ravi.tea" autoCapitalize="none" spellCheck={false} /></label>}
      <label className="full">Private note<textarea rows={2} maxLength={500} value={f.note} onChange={set("note")} /></label>
      <div className="ad-form-actions"><button className="ad-btn primary" disabled={busy}>Save</button><button type="button" className="ad-btn" onClick={close}>Cancel</button></div>
    </form>
  );
}

function BankPanel({ c, act, busy, cashfree }) {
  const [f, setF] = useState({ kind: "bank", holder: "", accountNumber: "", ifsc: "", vpa: "", pan: "", email: c.owner_email, phone: c.owner_phone });
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const submit = async (e) => {
    e.preventDefault();
    const r = await act({ action: "payout", ...f }, (res) => `Sent to Cashfree. Status: ${res.status}. It usually turns ACTIVE within a day; use "Check status".`);
    if (r) setF({ ...f, accountNumber: "", vpa: "", pan: "" });
  };
  return (
    <div className="ad-sub-panel" style={{ display: "grid", gap: 12 }}>
      <p className="ad-muted" style={{ margin: 0, fontSize: 14 }}>
        Once Cashfree approves this account, each customer payment for this shop is split at checkout and the shop&apos;s share goes straight to its bank (Cashfree Easy Split).
        Until then it comes to your Paytoken account. Paytoken keeps only the last 4 digits.
      </p>
      {!cashfree && <div className="ad-notice tone-warn">Add your Cashfree keys in Vercel first.</div>}
      {c.cf_vendor_id && (
        <div className="ad-actions" style={{ alignItems: "center" }}><span>Current: ••{c.payout_last4} · <strong>{c.cf_vendor_status || "pending"}</strong></span>
          <button className="ad-btn small" disabled={busy} onClick={() => act({ action: "payoutStatus" }, (r) => `Cashfree says: ${r.status}`)}><RefreshCw size={14} /> Check status</button></div>
      )}
      <form onSubmit={submit} className="ad-form">
        <label>Pay to<select value={f.kind} onChange={set("kind")}><option value="bank">Bank account</option><option value="upi">UPI ID</option></select></label>
        <label>Account holder (as in bank)<input required value={f.holder} onChange={set("holder")} autoComplete="off" /></label>
        {f.kind === "bank" ? (
          <>
            <label>Account number<input required inputMode="numeric" value={f.accountNumber} onChange={(e) => setF({ ...f, accountNumber: e.target.value.replace(/\D/g, "") })} autoComplete="off" /></label>
            <label>IFSC<input required value={f.ifsc} onChange={(e) => setF({ ...f, ifsc: e.target.value.toUpperCase() })} placeholder="SBIN0001234" autoComplete="off" /></label>
          </>
        ) : (
          <label>UPI ID<input required value={f.vpa} onChange={set("vpa")} placeholder="ravi@okaxis" autoComplete="off" /></label>
        )}
        <label>Owner&apos;s PAN<input required value={f.pan} onChange={(e) => setF({ ...f, pan: e.target.value.toUpperCase() })} placeholder="ABCDE1234F" autoComplete="off" /></label>
        <label>Owner&apos;s email<input type="email" required value={f.email} onChange={set("email")} /></label>
        <label>Owner&apos;s phone<input required inputMode="numeric" value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value.replace(/\D/g, "").slice(0, 10) })} /></label>
        <div className="ad-form-actions"><button className="ad-btn primary" disabled={busy || !cashfree}><Landmark size={16} /> {c.cf_vendor_id ? "Update account" : "Add account"}</button></div>
      </form>
    </div>
  );
}

function ClientLog({ id }) {
  const api = useAdminApi(`/api/admin/activity?target=${id}`);
  const [items, setItems] = useState(null);
  useEffect(() => { api("GET").then((r) => setItems(r.ok ? r.items : [])); }, [api]);
  if (!items) return <div className="ad-sub-panel ad-muted">Loading…</div>;
  if (!items.length) return <div className="ad-sub-panel ad-muted">No changes logged yet. From now on, every pause, edit, payment and reminder shows here.</div>;
  return (
    <div className="ad-sub-panel" style={{ padding: 0 }}>
      <table className="ad-table"><thead><tr><th>When</th><th>Who</th><th>What</th></tr></thead>
        <tbody>{items.map((a) => <tr key={a.id}><td style={{ whiteSpace: "nowrap" }}>{new Date(a.at).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" })}</td><td>{a.actor_email || "—"}</td><td><strong>{a.action}</strong>{a.details ? <span className="ad-muted"> · {a.details}</span> : null}</td></tr>)}</tbody></table>
    </div>
  );
}

// ---------- Owner verification (photo, ID, shop photo): the team checks and approves ----------
const KYC_CHIP = { pending: ["blue", "Waiting for your check"], approved: ["green", "Verified"], rejected: ["red", "Rejected: owner must send again"] };
function KycChip({ k }) {
  if (!k) return <Badge tone="gray">Not sent yet</Badge>;
  const [tone, text] = KYC_CHIP[k.status] || KYC_CHIP.pending;
  return <Badge tone={tone}>{text}</Badge>;
}
function KycPanel({ c, notify, reload }) {
  const api = useAdminApi("/api/admin/kyc");
  const [k, setK] = useState(undefined);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => { api("GET", null, `?shopId=${c.id}`).then((r) => setK(r.ok ? r.kyc : null)); }, [api, c.id]);
  const decide = async (action) => {
    if (action === "reject" && reason.trim().length < 3) return notify({ tone: "error", text: "Type why, so the owner knows what to fix." });
    setBusy(true);
    const r = await api("POST", { shopId: c.id, action, reason });
    setBusy(false);
    if (!r.ok) return notify({ tone: "error", text: r.error || "Could not save." });
    notify({ tone: "ok", text: action === "approve" ? `${c.name}: owner verified.` : `${c.name}: sent back to the owner.` });
    setK({ ...k, status: r.status, reject_reason: action === "reject" ? reason : "" });
    reload();
  };
  if (k === undefined) return <div className="ad-sub-panel ad-muted">Loading…</div>;
  if (!k) return <div className="ad-sub-panel ad-muted">The owner hasn&apos;t sent their photo and ID yet. New shops are asked at their first login; older shops are reminded and locked from 1 Feb 2027.</div>;
  const when = (d) => (d ? new Date(d).toLocaleString("en-IN", { day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit" }) : "—");
  return (
    <div className="ad-sub-panel" style={{ display: "grid", gap: 12 }}>
      <div className="kyc-adm-photos">
        {[["selfie", "Owner photo"], ["id", "ID card"], ["shop", "Shop front"]].map(([key, label]) => (
          <figure key={key}>{k.photos?.[key] ? <a href={k.photos[key]} target="_blank" rel="noreferrer"><img src={k.photos[key]} alt={label} /></a> : <div className="kyc-ph">No photo</div>}<figcaption>{label}</figcaption></figure>
        ))}
      </div>
      <dl className="ad-facts">
        <div><dt>Name (as on ID)</dt><dd>{k.owner_name}</dd></div>
        <div><dt>Mobile</dt><dd>{k.owner_phone}</dd></div>
        <div><dt>ID</dt><dd>{ID_TYPES[k.id_type] || k.id_type} ending {k.id_last4}</dd></div>
        <div><dt>Business proof</dt><dd>{k.business_proof || "—"}</dd></div>
        <div><dt>Shop address</dt><dd>{k.shop_address}</dd></div>
        <div><dt>Sent</dt><dd>{when(k.submitted_at)}</dd></div>
        <div><dt>Status</dt><dd><KycChip k={k} />{k.decided_at ? <span className="ad-muted"> · {when(k.decided_at)} by {k.decided_by}</span> : null}</dd></div>
      </dl>
      <p className="ad-muted" style={{ margin: 0, fontSize: 13 }}>Check: the face matches the ID photo, the name matches the ID and the shop agreement, and the shop photo is the real shop. Photo links work for 5 minutes; reopen this panel to see them again.</p>
      {k.status === "rejected" && <p className="err" style={{ margin: 0 }}>Rejected: {k.reject_reason}</p>}
      <label style={{ display: "grid", gap: 4 }}>Reason if rejecting (the owner sees this)<input style={{ width: "100%" }} value={reason} onChange={(e) => setReason(e.target.value)} maxLength={300} placeholder="e.g. ID photo is blurry, please take it again" /></label>
      <div className="ad-actions">
        <button className="ad-btn success" disabled={busy || k.status === "approved"} onClick={() => decide("approve")}><ShieldCheck size={14} /> Approve</button>
        <button className="ad-btn danger" disabled={busy || k.status === "rejected"} onClick={() => decide("reject")}><XCircle size={14} /> Reject and ask again</button>
      </div>
    </div>
  );
}

// ---------- AutoPay: the shop's Paytoken fee charged automatically every month/year (Cashfree Subscriptions) ----------
const AP = {
  NONE: ["Not set up", "gray"], LINK_SENT: ["Waiting for owner to approve", "amber"], INITIALIZED: ["Waiting for owner to approve", "amber"],
  BANK_APPROVAL_PENDING: ["Approved, bank confirming", "amber"], ACTIVE: ["On", "green"], ON_HOLD: ["On hold", "red"],
  PAYMENT_FAILED: ["Last charge failed", "red"], CUSTOMER_PAUSED: ["Paused by owner", "amber"], CUSTOMER_CANCELLED: ["Cancelled by owner", "red"],
  CANCELLED: ["Cancelled", "gray"], COMPLETED: ["Ended", "gray"], EXPIRED: ["Link expired", "gray"], LINK_EXPIRED: ["Link expired", "gray"],
};
function AutopayChip({ c }) {
  const [label, tone] = AP[c.autopay_status] || [c.autopay_status || "Not set up", "gray"];
  return <><Badge tone={tone}>{label}</Badge>{c.autopay_status === "ACTIVE" && c.autopay_next_date ? ` · next ${rupees(c.autopay_amount)} on ${fmtDate(c.autopay_next_date)}` : ""}</>;
}
export const autopayMessage = (c, link) =>
  `Hi ${c.name} 👋\n\nSet up AutoPay for your Paytoken plan so it renews by itself. No reminders, no missed days.\n\n` +
  `💳 ${rupees(c.plan_amount)} every ${c.billing_cycle === "yearly" ? "year" : "month"}\n` +
  `✅ Approve once in your UPI app with your UPI PIN (₹1 check, refunded)\n🔔 Your bank sends an SMS before every payment\n❌ Cancel any time from your UPI app\n\n` +
  `Tap to set it up (1 minute):\n${link}\n\n– Team Paytoken`;

function AutopayPanel({ c, act, busy, cashfree, base, notify }) {
  if (!("autopay_status" in c)) return <div className="ad-sub-panel"><p className="ad-muted" style={{ margin: 0 }}>Run the AutoPay database update in Supabase (paytoken-update-autopay.sql) to use this.</p></div>;
  const link = c.autopay_key ? `${base}/autopay/${c.id}?k=${c.autopay_key}` : "";
  const waiting = ["LINK_SENT", "INITIALIZED"].includes(c.autopay_status);
  const live = ["ACTIVE", "BANK_APPROVAL_PENDING", "ON_HOLD", "PAYMENT_FAILED", "CUSTOMER_PAUSED"].includes(c.autopay_status);
  const start = async () => {
    const r = await act({ action: "autopayStart" }, (x) => `AutoPay link made. First charge on ${fmtDate(x.firstCharge)}.`);
    if (r?.link && c.owner_phone) window.open(waTo(c.owner_phone, autopayMessage(c, r.link)), "_blank", "noopener");
  };
  const copy = async () => { try { await navigator.clipboard.writeText(link); notify({ tone: "ok", text: "AutoPay link copied." }); } catch { notify({ tone: "error", text: link }); } };
  return (
    <div className="ad-sub-panel">
      <p style={{ margin: "0 0 8px" }}><strong>AutoPay for the Paytoken plan</strong>: the owner approves once in their UPI app, and {c.plan_amount ? rupees(c.plan_amount) : "the plan price"} is charged every {c.billing_cycle === "yearly" ? "year" : "month"} by itself. Each charge is recorded here automatically (payment, invoice, plan date).</p>
      <p style={{ margin: "0 0 12px" }}>Status: <AutopayChip c={c} />{c.autopay_note ? <span className="ad-muted"> · {c.autopay_note}</span> : null}</p>
      {!cashfree && <p className="ad-notice tone-warn" style={{ margin: "0 0 10px" }}>Cashfree isn't connected yet (keys missing in Vercel), and Cashfree must switch on Subscriptions for your account.</p>}
      <div className="ad-actions">
        {!live && !waiting && <button className="ad-btn small success" disabled={busy || !cashfree || !c.plan_amount || !c.owner_phone} onClick={start}><Repeat size={14} /> Set up AutoPay &amp; send link</button>}
        {waiting && link && c.owner_phone && <a className="ad-btn small whatsapp" href={waTo(c.owner_phone, autopayMessage(c, link))} target="_blank" rel="noreferrer"><MessageCircle size={14} /> Send link again</a>}
        {waiting && link && <button className="ad-btn small" onClick={copy}><Copy size={14} /> Copy link</button>}
        {c.autopay_subscription_id && <button className="ad-btn small" disabled={busy} onClick={() => act({ action: "autopayRefresh" }, (x) => `AutoPay: ${x.label}`)}><RefreshCw size={14} /> Check status</button>}
        {(live || waiting) && <button className="ad-btn small" disabled={busy} onClick={() => confirm(`Cancel AutoPay for ${c.name}? You'll need to collect the plan fee by hand again.`) && act({ action: "autopayCancel" }, () => "AutoPay cancelled.")}><XCircle size={14} /> Cancel AutoPay</button>}
      </div>
      {!c.plan_amount && <p className="ad-muted" style={{ margin: "8px 0 0" }}>Set the plan price first (Edit).</p>}
      {!c.owner_phone && <p className="ad-muted" style={{ margin: "8px 0 0" }}>Add the owner's WhatsApp number first (Edit).</p>}
    </div>
  );
}

// Delete a shop's data for good (it left Paytoken, or asked to be erased). Type the shop name to confirm.
function PurgePanel({ c, notify, reload, onClose }) {
  const api = useAdminApi("/api/admin/purge");
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const go = async (e) => {
    e.preventDefault();
    if (!window.confirm(`Delete all of ${c.name}'s data now? This can't be undone.`)) return;
    setBusy(true);
    const r = await api("POST", { shopId: c.id, confirm: name });
    setBusy(false);
    if (!r.ok) return notify({ tone: "error", text: r.error || "Could not delete." });
    notify({ tone: "ok", text: `${c.name}: ${r.orders} orders, ${r.items} menu items and ${r.photos} photos deleted.` });
    onClose(); reload();
  };
  return (
    <form className="ad-sub-panel purge-panel" onSubmit={go}>
      <strong>Delete {c.name}&apos;s data</strong>
      <p className="ad-muted" style={{ margin: 0 }}>
        Use this when a shop leaves Paytoken, or asks for its data to be erased. It deletes all orders, the menu and food photos, tables and bills,
        reservations, staff access, cash counts and contact details, and the owner can no longer open the shop.
        It keeps only its payments to Paytoken (invoices) and the signed agreement, which the law needs you to keep.
        Ask the shop to download its data first (Settings → Download your data). This can&apos;t be undone.
      </p>
      {c.autopay_status === "ACTIVE" && <p className="err" style={{ margin: 0 }}>Cancel this shop&apos;s AutoPay first.</p>}
      <label>Type the shop name to confirm: <strong>{c.name}</strong>
        <input value={name} onChange={(e) => setName(e.target.value)} placeholder={c.name} autoComplete="off" />
      </label>
      <div className="row" style={{ gap: 8 }}>
        <button className="ad-btn danger" disabled={busy || name.trim().toLowerCase() !== c.name.trim().toLowerCase() || c.autopay_status === "ACTIVE"}>{busy ? "Deleting…" : "Delete data for good"}</button>
        <button type="button" className="ad-btn" onClick={onClose}>Cancel</button>
      </div>
    </form>
  );
}

// Team control of one shop: QR orders, cash only, the wallet (money held and refunds).
function useShopWallet(c, notify) {
  const api = useAdminApi("/api/admin/clients");
  const [d, setD] = useState(null);
  const [busy, setBusy] = useState(false);
  const call = async (body, ok) => {
    setBusy(true);
    const r = await api("POST", { shopId: c.id, ...body });
    setBusy(false);
    if (!r.ok) { notify({ tone: "error", text: r.error || "Something went wrong" }); return null; }
    if (ok) notify({ tone: "ok", text: ok(r) });
    return r;
  };
  const load = async () => { const r = await call({ action: "wallet", op: "summary" }); if (r) setD(r); };
  useEffect(() => { load(); }, [c.id]); // eslint-disable-line react-hooks/exhaustive-deps
  return { d, busy, call, load };
}

function ControlsPanel({ c, notify }) {
  const { d, busy, call, load } = useShopWallet(c, notify);
  if (!d) return <div className="ad-sub-panel"><p className="ad-muted">Loading…</p></div>;
  const sw = async (body, msg) => { if (await call(body, () => msg)) load(); };
  return (
    <div className="ad-sub-panel" style={{ display: "grid", gap: 10 }}>
      <strong>Controls for {c.name}</strong>
      <div className="ad-actions">
        {d.qr ? <button className="ad-btn small" disabled={busy} onClick={() => confirm("Pause QR orders? Customers see 'order at the counter'.") && sw({ action: "qrSwitch", qr: false }, "QR orders paused.")}>⏸️ Pause QR orders</button>
          : <button className="ad-btn small success" disabled={busy} onClick={() => sw({ action: "qrSwitch", qr: true }, "QR orders on.")}>▶️ Turn QR orders on</button>}
        {d.upi ? <button className="ad-btn small" disabled={busy} onClick={() => confirm("Switch this shop to cash only?") && sw({ action: "qrSwitch", upi: false }, "Cash only now.")}>💵 Cash only</button>
          : <button className="ad-btn small success" disabled={busy} onClick={() => sw({ action: "qrSwitch", upi: true }, "UPI back on.")}>▶️ Turn UPI on</button>}
        {d.on ? <button className="ad-btn small" disabled={busy} onClick={() => confirm("Turn the wallet off? Customers can't add or spend, but can still ask for their money back.") && sw({ action: "wallet", op: "off" }, "Wallet off.")}>👛 Turn wallet off</button>
          : <button className="ad-btn small" disabled={busy} onClick={() => sw({ action: "wallet", op: "on" }, "Wallet on.")}>👛 Turn wallet on</button>}
      </div>
      <p style={{ margin: 0 }}>👛 Wallet: <b>{d.on ? "On" : "Off"}</b> · {d.summary.wallets} customers · money held <b>{rupees(d.summary.held)}</b> · owed back if leaving <b>{rupees(d.summary.owed)}</b>{d.summary.requests ? ` · ${d.summary.requests} money-back request(s) waiting` : ""}</p>
      <p className="ad-muted" style={{ margin: 0, fontSize: 13 }}>QR: <b>{d.qr ? "taking orders" : "paused"}</b> · UPI: <b>{d.upi ? "on" : "cash only"}</b> · Plan: <b>{c.suspended ? "paused" : "active"}</b></p>
    </div>
  );
}

// A shop leaving Paytoken (or removing the QR): the steps, in order, so no customer's money is left behind.
function LeavePanel({ c, notify, reload, openPanel }) {
  const { d, busy, call, load } = useShopWallet(c, notify);
  if (!d) return <div className="ad-sub-panel"><p className="ad-muted">Loading…</p></div>;
  const s = d.summary;
  const refundAll = async () => {
    if (!confirm(`Give every customer their wallet money back (${rupees(s.owed)})? UPI top-ups go back to their UPI now; cash ones wait at the counter. The wallet turns off.`)) return;
    if (d.on) await call({ action: "wallet", op: "off" });
    const r = await call({ action: "wallet", op: "refundAll" }, (x) => `UPI: ${rupees(x.result.upiAmount)} back to ${x.result.upiWallets} customer(s). Cash: ${rupees(x.result.cashAmount)} waiting for ${x.result.cashWallets} customer(s) at the counter.`);
    if (r) load();
  };
  const Step = ({ done, n, children }) => <li className={done ? "leave-done" : ""}><b>{done ? "✅" : `${n}.`}</b> <span>{children}</span></li>;
  return (
    <div className="ad-sub-panel" style={{ display: "grid", gap: 10 }}>
      <strong>{c.name} is leaving Paytoken</strong>
      <ol className="leave-steps">
        <Step n={1} done={!d.qr}>Stop QR orders: <button className="ad-btn small" disabled={busy || !d.qr} onClick={async () => { if (await call({ action: "qrSwitch", qr: false }, () => "QR orders paused.")) load(); }}>⏸️ Pause QR orders</button> <span className="ad-muted">Customers who scan the old poster see &quot;order at the counter&quot;.</span></Step>
        <Step n={2} done={!d.on}>Stop new wallet money: <button className="ad-btn small" disabled={busy || !d.on} onClick={async () => { if (await call({ action: "wallet", op: "off" }, () => "Wallet off.")) load(); }}>👛 Turn wallet off</button> <span className="ad-muted">Customers can still open it and ask for their money back.</span></Step>
        <Step n={3} done={s.owed === 0 && s.requests === 0}>Give wallet money back: owed <b>{rupees(s.owed)}</b>{s.requests ? `, ${s.requests} request(s) waiting` : ""}. <button className="ad-btn small primary" disabled={busy || s.owed === 0} onClick={refundAll}>💸 Give everyone their money back</button> <span className="ad-muted">Cash parts: the owner hands them over from Live orders → 👛 Wallet → Money-back requests.</span></Step>
        <Step n={4} done={c.autopay_status !== "ACTIVE"}>Stop billing: <button className="ad-btn small" onClick={() => openPanel("autopay")}>Open AutoPay</button> and cancel it. Record any last payment.</Step>
        <Step n={5} done={c.suspended}>Pause the shop: <button className="ad-btn small" disabled={busy || c.suspended} onClick={async () => { if (confirm(`Pause ${c.name}?`) && await call({ action: "pause" }, () => `${c.name} paused.`)) reload(); }}>Pause</button> <span className="ad-muted">The menu link stays up so customers can still get wallet money back.</span></Step>
        <Step n={6} done={false}>When the owed money is ₹0 and the owner asks: <button className="ad-btn small danger" disabled={s.owed > 0} onClick={() => openPanel("purge")}>Delete data</button> <span className="ad-muted">Blocked while customers still have money.</span></Step>
      </ol>
      <p className="ad-muted" style={{ margin: 0, fontSize: 13 }}>Payments already made go to the shop&apos;s own bank; Paytoken holds nothing. The bonus the shop gave is not refunded. Ask the owner to take down the QR posters.</p>
    </div>
  );
}
