"use client";
import { useCallback, useEffect, useState } from "react";
import { supabaseBrowser } from "@/lib/supabaseBrowser";
import AgreementText from "@/components/AgreementText";
import { planSummary } from "@/lib/agreement";
import PaytokenLoader from "@/components/brand/PaytokenLoader";

const call = async (shopId, method, body) => {
  const { data } = await supabaseBrowser().auth.getSession();
  const r = await fetch(`/api/shops/${shopId}/agreement`, {
    method, headers: { "Content-Type": "application/json", Authorization: `Bearer ${data.session?.access_token || ""}` },
    body: body ? JSON.stringify(body) : undefined,
    signal: method === "GET" ? AbortSignal.timeout(8000) : undefined, // a slow check never leaves an empty screen
  });
  return { ok: r.ok, ...(await r.json().catch(() => ({}))) };
};

// Before the dashboard opens for the first time, the owner reads the shop agreement and taps "I agree".
// If the check can't run (network, database not updated), the dashboard opens as normal.
// Shops whose owner already accepted the agreement (kept while the app is open, so tabs open at once).
const agreed = new Map();

export default function AgreementGate({ shop, children }) {
  const [state, setStateRaw] = useState(() => agreed.get(shop.id) || null); // null = checking; remembered between tabs
  const setState = useCallback((v) => { if (v && !v.needed) agreed.set(shop.id, v); setStateRaw(v); }, [shop.id]);
  const [name, setName] = useState("");
  const [agree, setAgree] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const check = useCallback(async () => {
    // Whatever is slow (sign-in, network, server), the dashboard opens after 8 seconds.
    const limit = new Promise((resolve) => setTimeout(() => resolve({ needed: false }), 8000));
    setState(await Promise.race([call(shop.id, "GET").catch(() => ({ needed: false })), limit]));
  }, [shop.id]);
  useEffect(() => { if (!agreed.get(shop.id)) check(); }, [check, shop.id]); // once accepted, not asked again on every tab

  if (!state) return <PaytokenLoader />;
  if (!state.needed) return children;

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true); setError("");
    const r = await call(shop.id, "POST", { name, agree, version: state.version }).catch(() => ({ ok: false, error: "No internet. Please try again." }));
    setBusy(false);
    if (r.ok) setState({ ...state, needed: false });
    else setError(r.error || "Could not save. Please try again.");
  };

  return (
    <div className="card agreement-gate">
      <h2 style={{ marginTop: 0 }}>Welcome to Paytoken, {shop.name}</h2>
      <p>Before you start, please read your shop agreement. It says what Paytoken does for you, what you pay, and how customer money reaches your bank.</p>
      <p className="agreement-plan"><strong>Your plan:</strong> {planSummary(shop)}</p>
      <div className="agreement-scroll" tabIndex={0} aria-label="Shop agreement"><AgreementText shop={shop} /></div>
      <form onSubmit={submit} className="agreement-form">
        <label>Your full name<input value={name} onChange={(e) => setName(e.target.value)} required minLength={2} maxLength={80} autoComplete="name" /></label>
        <label className="agreement-check"><input type="checkbox" checked={agree} onChange={(e) => setAgree(e.target.checked)} /> I have read this agreement and I agree to it for {shop.name}.</label>
        {error && <p className="agreement-error" role="alert">{error}</p>}
        <button className="btn btn-ok" disabled={busy || !agree || name.trim().length < 2}>{busy ? "Saving…" : "I agree"}</button>
        <p className="muted" style={{ fontSize: 13, margin: 0 }}>Questions? Call or WhatsApp Paytoken before you agree. We save your name and the time you agreed.</p>
      </form>
    </div>
  );
}
