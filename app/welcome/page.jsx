"use client";
import PasswordInput from "@/components/PasswordInput";
import Logo from "@/components/brand/Logo";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { supabaseBrowser } from "@/lib/supabaseBrowser";

// The owner opens their welcome link from WhatsApp, sets a password, and lands in their dashboard.
export default function Welcome() {
  const router = useRouter();
  const [state, setState] = useState("checking"); // checking | ready | expired | saving
  const [email, setEmail] = useState("");
  const [pw, setPw] = useState("");
  const [pw2, setPw2] = useState("");
  const [msg, setMsg] = useState("");

  useEffect(() => {
    const sb = supabaseBrowser();
    const linkError = new URLSearchParams(window.location.hash.slice(1)).get("error_description");
    let done = false;
    const ok = (session) => { if (session?.user && !done) { done = true; setEmail(session.user.email || ""); setState("ready"); } };
    const { data: sub } = sb.auth.onAuthStateChange((_e, session) => ok(session));
    sb.auth.getSession().then(({ data }) => ok(data.session));
    const t = setTimeout(() => { if (!done) setState(linkError ? "expired" : "expired"); }, 4000);
    return () => { sub.subscription.unsubscribe(); clearTimeout(t); };
  }, []);

  const save = async (e) => {
    e.preventDefault();
    if (pw.length < 8) return setMsg("Use at least 8 characters.");
    if (pw !== pw2) return setMsg("The two passwords don't match.");
    setState("saving");
    const { error } = await supabaseBrowser().auth.updateUser({ password: pw });
    if (error) { setMsg(error.message); setState("ready"); return; }
    router.replace("/dashboard");
  };

  return (
    <main className="wrap" style={{ maxWidth: 440, padding: "48px 16px" }}>
      <Logo variant="onLight" height={44} style={{ marginBottom: 14 }} />
      <h1 style={{ fontSize: 28, marginBottom: 6 }}>Welcome to Paytoken</h1>
      {state === "checking" && <p className="muted">Opening your account…</p>}
      {state === "expired" && (
        <div className="card">
          <p style={{ marginTop: 0 }}>This link has expired or was already used.</p>
          <p className="muted">Ask the Paytoken team for a new link, or sign in if you already set your password.</p>
          <a href="/login" className="btn btn-red">Go to sign in</a>
        </div>
      )}
      {(state === "ready" || state === "saving") && (
        <form onSubmit={save} className="card" style={{ display: "grid", gap: 12 }}>
          <p style={{ margin: 0 }}>Set a password for <strong>{email}</strong>. You&apos;ll use it to sign in to your shop.</p>
          <label>New password<PasswordInput required minLength={8} value={pw} onChange={(e) => setPw(e.target.value)} autoComplete="new-password" style={{ width: "100%" }} /></label>
          <label>Type it again<PasswordInput required minLength={8} value={pw2} onChange={(e) => setPw2(e.target.value)} autoComplete="new-password" style={{ width: "100%" }} /></label>
          {msg && <p className="err" role="alert" style={{ margin: 0 }}>{msg}</p>}
          <button className="btn-red" disabled={state === "saving"}>{state === "saving" ? "Saving…" : "Save and open my shop"}</button>
        </form>
      )}
    </main>
  );
}
