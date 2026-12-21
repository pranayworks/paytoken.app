"use client";
import Logo from "@/components/brand/Logo";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { supabaseBrowser } from "@/lib/supabaseBrowser";

export default function Login() {
  const router = useRouter();
  const [mode, setMode] = useState("signin");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setMsg("");
    const sb = supabaseBrowser();
    const { data, error } =
      mode === "signin"
        ? await sb.auth.signInWithPassword({ email, password })
        : await sb.auth.signUp({ email, password });
    setBusy(false);
    if (error) return setMsg(error.message);
    // ?next=/attend/… brings staff back to where they scanned (only paths on this site).
    const next = typeof window !== "undefined" ? new URLSearchParams(window.location.search).get("next") || "" : "";
    if (data.session) router.replace(/^\/(?!\/)/.test(next) ? next : "/dashboard");
    else setMsg("Check your email to confirm your account, then sign in.");
  };

  return (
    <main className="wrap" style={{ maxWidth: 420, padding: "48px 16px" }}>
      <Logo variant="onLight" height={44} style={{ marginBottom: 14 }} />
      <h1 className="sr-only">Paytoken</h1>
      <p className="muted">Shop owner {mode === "signin" ? "sign in" : "sign up"}</p>
      <form onSubmit={submit} className="card" style={{ display: "grid", gap: 12 }}>
        <label>Email<input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} style={{ width: "100%" }} autoComplete="email" /></label>
        <label>Password<input type="password" required minLength={8} value={password} onChange={(e) => setPassword(e.target.value)} style={{ width: "100%" }}
          autoComplete={mode === "signin" ? "current-password" : "new-password"} /></label>
        {msg && <p role="status" className="err" style={{ margin: 0 }}>{msg}</p>}
        <button className="btn-red" disabled={busy}>{busy ? "Please wait…" : mode === "signin" ? "Sign in" : "Create account"}</button>
        <button type="button" className="btn-soft" onClick={() => setMode(mode === "signin" ? "signup" : "signin")}>
          {mode === "signin" ? "New shop? Create an account" : "Have an account? Sign in"}
        </button>
      </form>
    </main>
  );
}
