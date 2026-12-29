"use client";
import PasswordInput from "@/components/PasswordInput";
import HelpButton from "@/components/HelpButton";
import Logo from "@/components/brand/Logo";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { supabaseBrowser } from "@/lib/supabaseBrowser";
import { loginEmail, isPhone } from "@/lib/staffLogin";

export default function Login() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);
  const [forgot, setForgot] = useState(false);
  const [sent, setSent] = useState(false);

  const sendReset = async (e) => {
    e.preventDefault();
    if (isPhone(email) && !email.includes("@")) return setMsg("Staff: please ask your shop owner. They can send you a new link from the Staff page.");
    setBusy(true);
    setMsg("");
    const r = await fetch("/api/forgot", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email }) }).catch(() => null);
    const j = await r?.json().catch(() => ({}));
    setBusy(false);
    if (!r) return setMsg("No internet. Please try again.");
    if (!r.ok) return setMsg(j?.error || "Could not send. Please try again.");
    setSent(true);
  };

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setMsg("");
    const sb = supabaseBrowser();
    // Accounts are made only by the Paytoken team (welcome link) or by the owner for staff. No public sign-up.
    const { data, error } = await sb.auth.signInWithPassword({ email: loginEmail(email), password });
    setBusy(false);
    if (error) return setMsg(/invalid login/i.test(error.message) ? "Wrong login or password. Please check and try again." : error.message);
    // ?next=/attend/… brings staff back to where they scanned (only paths on this site).
    const next = typeof window !== "undefined" ? new URLSearchParams(window.location.search).get("next") || "" : "";
    if (data.session) router.replace(/^\/(?!\/)/.test(next) ? next : "/dashboard");
    else setMsg("Could not sign in. Please try again.");
  };

  return (
    <main className="wrap" style={{ maxWidth: 420, padding: "48px 16px" }}>
      <Logo variant="onLight" height={44} style={{ marginBottom: 14 }} />
      <h1 className="sr-only">Paytoken</h1>
      <p className="muted">Shop owner and staff sign in</p>
      {forgot ? (
        <form onSubmit={sendReset} className="card" style={{ display: "grid", gap: 12 }}>
          {sent ? (
            <>
              <p role="status" style={{ margin: 0 }}>📩 <b>Check your email.</b> If <b>{email}</b> has a Paytoken account, we&apos;ve sent a link to choose a new password. It works once, for 1 hour. Also check Spam.</p>
              <button type="button" className="btn-soft" onClick={() => { setForgot(false); setSent(false); }}>Back to sign in</button>
            </>
          ) : (
            <>
              <p style={{ margin: 0 }}>Type the email you sign in with. We&apos;ll email you a link to choose a new password.</p>
              <label>Email<input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} style={{ width: "100%" }} autoComplete="email" /></label>
              {msg && <p role="status" className="err" style={{ margin: 0 }}>{msg}</p>}
              <button className="btn-red" disabled={busy}>{busy ? "Sending…" : "Email me a reset link"}</button>
              <button type="button" className="btn-soft" onClick={() => { setForgot(false); setMsg(""); }}>Back to sign in</button>
            </>
          )}
          <p className="muted" style={{ margin: 0, fontSize: 14, textAlign: "center" }}>No email? <a href={`https://wa.me/918074935169?text=${encodeURIComponent("Hi Paytoken! I forgot my password / can't sign in.")}`}>WhatsApp us</a></p>
        </form>
      ) : (
      <form onSubmit={submit} className="card" style={{ display: "grid", gap: 12 }}>
        <label>Email or mobile number<input type="text" inputMode="email" required value={email} onChange={(e) => setEmail(e.target.value)} style={{ width: "100%" }} autoComplete="username" placeholder="Owners: email · Staff: mobile number" /></label>
        <label>Password<PasswordInput required minLength={8} value={password} onChange={(e) => setPassword(e.target.value)} style={{ width: "100%" }}
          autoComplete="current-password" /></label>
        {msg && <p role="status" className="err" style={{ margin: 0 }}>{msg}</p>}
        <button className="btn-red" disabled={busy}>{busy ? "Please wait…" : "Sign in"}</button>
        <button type="button" className="btn-soft" onClick={() => { setForgot(true); setMsg(""); }}>Forgot password?</button>
        <p style={{ margin: 0, textAlign: "center" }}><HelpButton label="Trouble signing in? Tell us" variant="link" /></p>
        <p className="muted" style={{ margin: 0, fontSize: 14, textAlign: "center" }}>New shop? <a href="/#demo">Book a free demo</a> and we&apos;ll set up your account.</p>
      </form>
      )}
    </main>
  );
}
