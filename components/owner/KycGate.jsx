"use client";
import { useCallback, useEffect, useState } from "react";
import { ShieldCheck, Camera, Clock3 } from "lucide-react";
import { supabaseBrowser } from "@/lib/supabaseBrowser";
import { shrinkImage } from "@/lib/shrinkImage";
import { useTr } from "@/components/owner/OwnerShell";
import { ID_TYPES, KYC_PHOTOS } from "@/lib/kyc";
import PaytokenLoader from "@/components/brand/PaytokenLoader";

// A fresh sign-in token. Taking the photos can take long (or the phone slept), so an old one is renewed first.
const token = async (renew = false) => {
  const auth = supabaseBrowser().auth;
  const s = (await auth.getSession()).data.session;
  if (!renew && s?.access_token && (s.expires_at || 0) * 1000 > Date.now() + 60000) return s.access_token;
  const r = await auth.refreshSession().catch(() => null);
  return r?.data?.session?.access_token || s?.access_token || "";
};
// Checked once while the app is open, so switching tabs doesn't ask again.
const known = new Map();
const PHOTO_HELP = {
  selfie: "Take a clear photo of your face now (front camera). No sunglasses or cap.",
  id: "Photo of the front of your ID. For Aadhaar use a masked Aadhaar (only last 4 digits showing).",
  shop: "Photo of your shop from outside, with the board/name visible if you have one.",
};
const CAPTURE = { selfie: "user", id: "environment", shop: "environment" };

function KycForm({ shop, state, onDone, onLater }) {
  const tr = useTr();
  const [f, setF] = useState({ owner_name: state.prefill?.owner_name || "", owner_phone: state.prefill?.owner_phone || "", shop_address: "", id_type: "", id_last4: "", business_proof: "", confirm: false });
  const [pics, setPics] = useState({});
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const set = (k) => (e) => setF({ ...f, [k]: e.target.type === "checkbox" ? e.target.checked : e.target.value });

  const pick = async (k, file) => {
    if (!file) return;
    setErr("");
    try {
      const blob = await shrinkImage(file, 1280, 0.82);
      setPics((p) => { if (p[k]?.url) URL.revokeObjectURL(p[k].url); return { ...p, [k]: { blob, url: URL.createObjectURL(blob) } }; });
    } catch (e) { setErr(tr(e.message)); }
  };

  const submit = async (e) => {
    e.preventDefault();
    for (const k of Object.keys(KYC_PHOTOS)) if (!pics[k]) return setErr(tr("Please add the {photo}.", { photo: tr(KYC_PHOTOS[k]).toLowerCase() }));
    setBusy(true); setErr("");
    const body = new FormData();
    for (const [k, v] of Object.entries(f)) body.append(k, String(v));
    for (const k of Object.keys(KYC_PHOTOS)) body.append(k, pics[k].blob, `${k}.jpg`);
    try {
      let r = await fetch(`/api/shops/${shop.id}/kyc`, { method: "POST", headers: { Authorization: `Bearer ${await token()}` }, body });
      if (r.status === 401) r = await fetch(`/api/shops/${shop.id}/kyc`, { method: "POST", headers: { Authorization: `Bearer ${await token(true)}` }, body }); // login expired: renew once
      const j = await r.json().catch(() => ({}));
      if (!r.ok) { setErr(tr(j.error || "Could not save. Please try again.")); setBusy(false); return; }
      onDone();
    } catch { setErr(tr("No internet. Please try again.")); setBusy(false); }
  };

  return (
    <form className="card kyc-card" onSubmit={submit}>
      <div className="kyc-head"><ShieldCheck size={28} /><div>
        <h2 style={{ margin: 0 }}>{tr("Verify your shop")}</h2>
        <p className="muted" style={{ margin: "4px 0 0" }}>{tr("Paytoken checks every shop owner once. This keeps your shop, your money and your customers safe. It takes 3 minutes.")}</p>
      </div></div>
      {state.status === "rejected" && <div className="kyc-reject" role="alert">❌ {tr("Paytoken could not approve your details:")} <b>{state.reason}</b> {tr("Please fix it and send again.")}</div>}
      {!state.locked && state.deadline && <p className="kyc-due">⏰ {tr("Please finish this by {date}. After that, the owner portal stays locked until it's done.", { date: new Date(`${state.deadline}T12:00:00+05:30`).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" }) })}</p>}

      <fieldset className="kyc-set"><legend>{tr("Your details")}</legend>
        <label>{tr("Full name (as on your ID)")}<input value={f.owner_name} onChange={set("owner_name")} required minLength={2} maxLength={80} autoComplete="name" /></label>
        <label>{tr("Mobile number")}<input value={f.owner_phone} onChange={set("owner_phone")} required inputMode="numeric" maxLength={14} autoComplete="tel" placeholder="98xxxxxxxx" /></label>
        <label>{tr("Full shop address")}<textarea value={f.shop_address} onChange={set("shop_address")} required minLength={10} maxLength={300} rows={2} placeholder={tr("Shop no, street, area, city, PIN")} /></label>
        <div className="kyc-two">
          <label>{tr("ID type")}<select value={f.id_type} onChange={set("id_type")} required><option value="">{tr("Choose…")}</option>{Object.entries(ID_TYPES).map(([k, v]) => <option key={k} value={k}>{tr(v)}</option>)}</select></label>
          <label>{tr("Last 4 of ID number")}<input value={f.id_last4} onChange={set("id_last4")} required maxLength={4} minLength={4} autoCapitalize="characters" placeholder="1234" /></label>
        </div>
        <label>{tr("GST / Udyam / FSSAI number (if you have one)")}<input value={f.business_proof} onChange={set("business_proof")} maxLength={40} /></label>
      </fieldset>

      <fieldset className="kyc-set"><legend>{tr("Photos")}</legend>
        <div className="kyc-photos">
          {Object.entries(KYC_PHOTOS).map(([k, label]) => (
            <label key={k} className={`kyc-photo${pics[k] ? " has" : ""}`}>
              {pics[k] ? <img src={pics[k].url} alt={tr(label)} /> : <span className="kyc-ph"><Camera size={26} /></span>}
              <b>{tr(label)}</b>
              <small>{tr(PHOTO_HELP[k])}</small>
              <span className="btn-soft btn">{pics[k] ? tr("Change photo") : tr("Add photo")}</span>
              <input type="file" accept="image/*" capture={CAPTURE[k]} hidden onChange={(e) => { pick(k, e.target.files?.[0]); e.target.value = ""; }} />
            </label>
          ))}
        </div>
      </fieldset>

      <label className="agreement-check"><input type="checkbox" checked={f.confirm} onChange={set("confirm")} /> {tr("I confirm these details and photos are true and mine, and I run {shop}. Giving false details can close the account.", { shop: shop.name })}</label>
      {err && <p className="err" role="alert" style={{ margin: 0 }}>{err}</p>}
      <button className="btn btn-red" disabled={busy || !f.confirm}>{busy ? tr("Sending…") : tr("Send for verification")}</button>
      <p className="muted" style={{ fontSize: 13, margin: 0 }}>🔒 {tr("Only the Paytoken team can see these photos. We keep only the last 4 digits of your ID number.")}</p>
      {onLater && <button type="button" className="btn-soft" onClick={onLater}>{tr("Later")}</button>}
    </form>
  );
}

// Wraps the owner's pages. New shops: locked until the owner sends their details. Older shops: a reminder until the deadline.
export default function KycGate({ shop, children }) {
  const tr = useTr();
  const [state, setRaw] = useState(() => known.get(shop.id) || null);
  const setState = useCallback((v) => { known.set(shop.id, v); setRaw(v); }, [shop.id]);
  const [open, setOpen] = useState(false);

  const check = useCallback(async () => {
    const open = { needed: false, locked: false, status: "none" };
    // Never leave the owner on a loading screen: whatever is slow (sign-in, network, server), open the shop after 8 seconds.
    const limit = new Promise((resolve) => setTimeout(() => resolve(open), 8000));
    const ask = (async () => {
      const r = await fetch(`/api/shops/${shop.id}/kyc`, { headers: { Authorization: `Bearer ${await token()}` }, signal: AbortSignal.timeout(8000) });
      return r.ok ? await r.json() : open;
    })().catch(() => open);
    setState(await Promise.race([ask, limit]));
  }, [shop.id, setState]);
  useEffect(() => { if (!known.get(shop.id)) check(); }, [check, shop.id]);

  if (!state) return <PaytokenLoader />;
  const done = () => { setOpen(false); setState({ ...state, needed: false, locked: false, status: "pending" }); };
  if (state.locked) return <KycForm shop={shop} state={state} onDone={done} />;
  if (state.needed) return (
    <>
      {open ? <KycForm shop={shop} state={state} onDone={done} onLater={() => setOpen(false)} />
        : <div className="kyc-banner"><ShieldCheck size={20} /><span>{state.status === "rejected" ? tr("Paytoken could not approve your details. Please send them again.") : tr("Please verify your shop (owner photo, ID and shop photo).")}</span><button type="button" className="btn btn-red" onClick={() => setOpen(true)}>{tr("Verify now")}</button></div>}
      {!open && children}
    </>
  );
  if (state.status === "pending") return (
    <><div className="kyc-banner pending"><Clock3 size={20} /><span>{tr("Your verification is with Paytoken for checking. You can use your shop meanwhile.")}</span></div>{children}</>
  );
  return children;
}
