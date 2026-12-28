"use client";
import { useCallback, useEffect, useState } from "react";
import { CheckCircle2, AlertTriangle, Link2, RefreshCw, Trash2 } from "lucide-react";
import { supabaseBrowser } from "@/lib/supabaseBrowser";
import { useTr } from "@/components/owner/OwnerShell";

export const ISSUE_HELP = {
  keys: "Cashfree did not accept your saved keys. Open Cashfree → Developers → API Keys, copy the LIVE App ID and Secret Key again, and paste them below.",
  account: "Cashfree has stopped payments on your account (KYC update, account not live yet, or a hold). Only Cashfree can fix this: call Cashfree support or use the chat in your Cashfree dashboard and say: \"My payment gateway is not accepting payments. Please tell me what is pending.\"",
  whitelist: "Cashfree is blocking payments from the Paytoken website. Open your Cashfree dashboard → Developers → Whitelisting, add the website paytoken-app.vercel.app, and save. Payments start again within 10 minutes.",
  cashfree: "Cashfree is not responding right now. Payments will start again on their own when Cashfree is back.",
  upi: "Cashfree accepts payments on your account, but UPI is not switched on. Ask Cashfree support to enable UPI on your account.",
};
const STEP = { keys: "Cashfree accepts the keys", orders: "Account can take payments (live, KYC done, website allowed)", upi: "UPI is switched on" };

async function call(shopId, method, body) {
  const { data } = await supabaseBrowser().auth.getSession();
  const res = await fetch(`/api/shops/${shopId}/gateway`, {
    method, headers: { Authorization: `Bearer ${data.session?.access_token || ""}`, ...(body ? { "Content-Type": "application/json" } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(json.error || "Something went wrong. Please try again.");
  return json;
}

// Settings → Online payments: the shop connects its OWN Cashfree account, so customers' UPI money goes straight to its bank.
export default function OnlinePayments({ shop, onChange }) {
  const tr = useTr();
  const owner = (shop.role || "owner") === "owner";
  const [g, setG] = useState(null);
  const [form, setForm] = useState({ clientId: "", clientSecret: "" });
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState("");
  const [msg, setMsg] = useState(null);
  const [steps, setSteps] = useState(null); // the last full check, step by step
  const host = typeof window !== "undefined" ? window.location.host : "paytoken-app.vercel.app";

  const load = useCallback(() => call(shop.id, "GET").then(setG).catch((e) => setMsg({ ok: false, text: e.message })), [shop.id]);
  useEffect(() => { load(); }, [load]);

  const run = async (kind, fn) => {
    setBusy(kind); setMsg(null);
    try { await fn(); } catch (e) { setMsg({ ok: false, text: tr(e.message) }); }
    setBusy("");
  };
  const save = () => run("save", async () => {
    const out = await call(shop.id, "POST", { action: "save", ...form });
    setG(out); setEditing(false); setForm({ clientId: "", clientSecret: "" });
    setSteps(out.check?.steps || null);
    setMsg(out.check && !out.check.ok
      ? { ok: false, text: tr("Keys saved, but Cashfree can't take UPI payments on this account yet:") + " " + tr(ISSUE_HELP[out.check.issue] || ISSUE_HELP.cashfree) }
      : { ok: true, text: tr("Connected and checked. Cashfree is ready to take UPI payments.") });
    onChange?.();
  });
  const test = () => run("test", async () => {
    const out = await call(shop.id, "POST", { action: "test" });
    setG(out);
    setSteps(out.check?.steps || null);
    setMsg(out.status === "ok" ? { ok: true, text: tr("Working. Cashfree is ready to take UPI payments (checked without charging anyone).") } : { ok: false, text: tr(ISSUE_HELP[out.issue] || ISSUE_HELP.cashfree) });
  });
  const remove = () => {
    if (!confirm(tr("Remove your Cashfree keys? Customers will not be able to pay online until you connect again."))) return;
    run("remove", async () => { setG(await call(shop.id, "DELETE")); onChange?.(); });
  };

  if (!g) return <section className="card own-gw" id="online-payments"><h3 className="own-gw-h">{tr("Online payments")}</h3><p className="ad-muted">{msg ? msg.text : tr("Loading…")}</p></section>;
  const down = g.connected && g.status === "down";
  const showForm = owner && (!g.connected || editing);

  return (
    <section className="card own-gw" id="online-payments">
      <h3 className="own-gw-h"><Link2 size={18} /> {tr("Online payments")}</h3>
      <p className="ad-muted" style={{ marginTop: 0 }}>{tr("Customers pay by UPI and the money goes straight to your own bank account through your own Cashfree account. Paytoken never holds your money.")}</p>

      {g.connected && (
        <div className={`own-gw-status ${down ? "bad" : "ok"}`} role="status">
          {down ? <AlertTriangle size={20} /> : <CheckCircle2 size={20} />}
          <div>
            <strong>{down ? tr("Online payments are OFF") : tr("Connected and working")}</strong>
            <div>{down ? tr(ISSUE_HELP[g.issue] || ISSUE_HELP.cashfree) : tr("App ID {id} · Secret ••••{last4}", { id: g.clientId, last4: g.secretLast4 })}</div>
            {down && g.detail && <div className="ad-muted" style={{ fontSize: 13 }}>{tr("Cashfree said:")} “{g.detail}”</div>}
            {down && <div className="own-gw-note">{tr("Meanwhile customers can still order and pay at the counter.")}</div>}
            {!down && !g.live && <div className="own-gw-note">{tr("Paytoken will switch your shop to live payments after a quick check. Until then customers see test payments.")}</div>}
          </div>
        </div>
      )}

      {!g.connected && (
        <ol className="own-gw-steps">
          <li>{tr("Open merchant.cashfree.com and sign up with your own phone number. It's free.")}</li>
          <li>{tr("Finish KYC with your PAN, Aadhaar and bank account. Cashfree usually approves in 1–2 working days.")}</li>
          <li>{tr("In Cashfree, open Developers → Whitelisting and add this website: {host}", { host })}</li>
          <li>{tr("Open Developers → API Keys → Live (Production), copy the App ID and Secret Key, and paste them below.")}</li>
        </ol>
      )}

      {showForm && (
        <div className="own-gw-form">
          <label>{tr("App ID (Client ID)")}<input value={form.clientId} onChange={(e) => setForm({ ...form, clientId: e.target.value.trim() })} autoComplete="off" spellCheck={false} disabled={!!busy} /></label>
          <label>{tr("Secret Key")}<input type="password" value={form.clientSecret} onChange={(e) => setForm({ ...form, clientSecret: e.target.value.trim() })} autoComplete="new-password" spellCheck={false} disabled={!!busy} /></label>
          <p className="ad-muted" style={{ fontSize: 13, margin: 0 }}>{tr("Your Secret Key is locked before it is saved. Never share it on WhatsApp or with anyone.")}</p>
          <div className="row" style={{ gap: 8 }}>
            <button className="btn" onClick={save} disabled={!!busy || !form.clientId || !form.clientSecret}>{busy === "save" ? tr("Checking with Cashfree…") : tr("Connect")}</button>
            {editing && <button className="btn-soft" onClick={() => setEditing(false)} disabled={!!busy}>{tr("Cancel")}</button>}
          </div>
        </div>
      )}

      {g.connected && owner && !editing && (
        <div className="row" style={{ gap: 8, marginTop: 10 }}>
          <button className="btn-soft" onClick={test} disabled={!!busy}><RefreshCw size={16} /> {busy === "test" ? tr("Checking…") : tr("Check now")}</button>
          <button className="btn-soft" onClick={() => setEditing(true)} disabled={!!busy}>{tr("Change keys")}</button>
          <button className="btn-soft" onClick={remove} disabled={!!busy}><Trash2 size={16} /> {tr("Remove")}</button>
        </div>
      )}
      {msg && <p role="status" style={{ margin: 0, fontWeight: 600, color: msg.ok ? "var(--green, #15803d)" : "var(--red, #b91c1c)" }}>{msg.text}</p>}
      {steps && (
        <ul className="gw-steps">
          {Object.keys(STEP).map((k) => {
            const st = steps.find((x) => x.key === k);
            return <li key={k} className={st ? (st.ok ? "ok" : "bad") : "skip"}>{st ? (st.ok ? "✅" : "❌") : "⏸️"} {tr(STEP[k])}{st && !st.ok && st.detail ? <small> · {tr("Cashfree said:")} “{st.detail}”</small> : null}</li>;
          })}
        </ul>
      )}
    </section>
  );
}
