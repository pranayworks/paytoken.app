"use client";
import { useCallback, useEffect, useState } from "react";
import { CheckCircle2, XCircle, IndianRupee } from "lucide-react";
import { useAdminApi } from "./useAdminApi";
import { Panel, Notice, Badge } from "./ui";
import { rupees } from "@/lib/format";

const when = (t) => (t ? new Date(t).toLocaleString("en-IN", { timeZone: "Asia/Kolkata", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" }) : "");

// Plan payments straight to Paytoken's UPI ID: where the money goes (your UPI ID), and the payments shop owners
// say they made. Check each in your bank / UPI app by its UPI reference (UTR), then Confirm (plan extends, bill made)
// or Reject. Shops waiting here aren't paused automatically.
export default function PlanUpiPanel({ onChange }) {
  const api = useAdminApi("/api/admin/plan-upi");
  const [d, setD] = useState(null);
  const [vpa, setVpa] = useState("");
  const [name, setName] = useState("");
  const [busy, setBusy] = useState("");
  const [msg, setMsg] = useState(null);
  const load = useCallback(async () => {
    const r = await api("GET");
    if (r.ok) { setD(r); setVpa(r.vpa || ""); setName(r.name || ""); }
  }, [api]);
  useEffect(() => { load(); }, [load]);
  if (!d) return null;
  const pending = d.claims.filter((c) => c.status === "pending");
  const done = d.claims.filter((c) => c.status !== "pending").slice(0, 10);

  const save = async (e) => {
    e.preventDefault(); setBusy("save"); setMsg(null);
    const r = await api("POST", { action: "settings", vpa, name });
    setBusy(""); setMsg(r.ok ? { ok: true, text: vpa ? `Saved. Shop owners now see "Pay by UPI to ${vpa}".` : "UPI payments to Paytoken turned off." } : { ok: false, text: r.error });
    load();
  };
  const decide = async (c, action) => {
    if (action === "reject" && !confirm(`Reject ₹${c.amount} from ${c.shops?.name || "this shop"} (UTR ${c.utr})? Their plan won't be extended.`)) return;
    setBusy(c.id); setMsg(null);
    const r = await api("POST", { action, id: c.id });
    setBusy("");
    setMsg(r.ok ? { ok: true, text: action === "confirm" ? `Confirmed. ${c.shops?.name || "The shop"}'s plan is extended and the bill is made.` : "Rejected." } : { ok: false, text: r.error });
    load(); if (action === "confirm") onChange?.();
  };

  return (
    <Panel title={`UPI payments to Paytoken${pending.length ? ` · ${pending.length} to confirm` : ""}`} icon={IndianRupee}>
      <div className="ad-sub-panel" style={{ display: "grid", gap: 10 }}>
        {!d.ready && <Notice tone="warn">Run database update 065 in Supabase to turn this on.</Notice>}
        <form onSubmit={save} style={{ display: "grid", gap: 8 }}>
          <b>Where shop owners pay their plan</b>
          <span className="ad-muted" style={{ fontSize: 13 }}>Your own UPI ID. Owners see &quot;Pay by UPI&quot; with the amount filled in, then send you the UPI reference number. You confirm it here.</span>
          <div className="row" style={{ gap: 8, flexWrap: "wrap" }}>
            <input value={vpa} onChange={(e) => setVpa(e.target.value.replace(/\s+/g, "").toLowerCase().slice(0, 80))} placeholder="yourname@okaxis" aria-label="Your UPI ID" style={{ flex: "1 1 220px" }} autoCapitalize="none" />
            <input value={name} onChange={(e) => setName(e.target.value.slice(0, 40))} placeholder="Name shown (e.g. Paytoken)" aria-label="Name shown in UPI app" style={{ flex: "1 1 180px" }} />
            <button className="ad-btn primary" disabled={busy === "save"}>{busy === "save" ? "Saving…" : "Save"}</button>
          </div>
        </form>
      </div>
      {msg && <div style={{ padding: "0 16px" }}><Notice tone={msg.ok ? "success" : "error"}>{msg.text}</Notice></div>}
      {pending.length === 0 ? <p className="ad-muted" style={{ padding: "4px 16px 14px", margin: 0 }}>No UPI payments waiting.</p> : (
        <ul className="ad-list">
          {pending.map((c) => (
            <li key={c.id}>
              <div style={{ display: "grid", gap: 2 }}>
                <b>{c.shops?.name || "Shop"} · {rupees(c.amount)} <Badge tone="amber">{c.months === 12 ? "1 year" : "1 month"}</Badge></b>
                <span className="ad-muted" style={{ fontSize: 13 }}>UTR <b>{c.utr}</b> · sent {when(c.created_at)}</span>
              </div>
              <div className="ad-actions">
                <button className="ad-btn small success" disabled={!!busy} onClick={() => decide(c, "confirm")}><CheckCircle2 size={14} /> Confirm</button>
                <button className="ad-btn small" disabled={!!busy} onClick={() => decide(c, "reject")}><XCircle size={14} /> Reject</button>
              </div>
            </li>
          ))}
        </ul>
      )}
      {done.length > 0 && (
        <details style={{ padding: "0 16px 14px" }}>
          <summary className="ad-muted" style={{ cursor: "pointer", fontSize: 13 }}>Recently decided ({done.length})</summary>
          <ul className="ad-list">{done.map((c) => <li key={c.id}><span>{c.shops?.name} · {rupees(c.amount)} · UTR {c.utr}</span><Badge tone={c.status === "confirmed" ? "green" : "red"}>{c.status}</Badge></li>)}</ul>
        </details>
      )}
    </Panel>
  );
}
