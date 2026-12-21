"use client";
import { use, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Eye, EyeOff, CheckCircle2 } from "lucide-react";
import Logo from "@/components/brand/Logo";
import PaytokenLoader from "@/components/brand/PaytokenLoader";
import { supabaseBrowser } from "@/lib/supabaseBrowser";
import { whatsappSalesLink } from "@/lib/site";
import HelpButton from "@/components/HelpButton";

// A new client's welcome page: paytoken-app.vercel.app/w/<code>. Greets them by name, shows their email,
// and they choose a password. The password is saved on Paytoken's server, then they're signed in straight away.
export default function WelcomeLink({ params }) {
  const { code } = use(params);
  const router = useRouter();
  const [info, setInfo] = useState(null);
  const [pw, setPw] = useState("");
  const [pw2, setPw2] = useState("");
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const [done, setDone] = useState(false);
  const [emailed, setEmailed] = useState(false);
  const [signedInAs, setSignedInAs] = useState("");
  useEffect(() => { supabaseBrowser().auth.getSession().then(({ data }) => setSignedInAs(data.session?.user?.email || "")).catch(() => {}); }, []);

  useEffect(() => {
    fetch(`/api/welcome/${encodeURIComponent(code)}`, { cache: "no-store" }).then((r) => r.json()).then(setInfo).catch(() => setInfo({ state: "offline" }));
  }, [code]);

  const save = async (e) => {
    e.preventDefault();
    setMsg("");
    if (pw.length < 8) return setMsg("Please use at least 8 characters.");
    if (pw !== pw2) return setMsg("The two passwords don't match. Please type them again.");
    setBusy(true);
    try {
      const r = await fetch(`/api/welcome/${encodeURIComponent(code)}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ password: pw }) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) { setMsg(j.error || "Something went wrong. Please try again."); if (j.code === "used" || j.code === "expired") setInfo({ state: j.code }); setBusy(false); return; }
      const sb = supabaseBrowser();
      // Someone else is already signed in on this phone (e.g. the owner opened their staff member's link to try it):
      // keep them signed in, and just confirm the password is set. Never sign anyone out.
      const { data: cur } = await sb.auth.getSession().catch(() => ({ data: {} }));
      const other = cur?.session?.user?.email && cur.session.user.email.toLowerCase() !== String(j.email).toLowerCase();
      setEmailed(!!j.emailed);
      if (other) { setDone("other"); setBusy(false); return; }
      const { error } = await sb.auth.signInWithPassword({ email: j.email, password: pw });
      setDone(true);
      setTimeout(() => router.replace(error ? "/login" : j.landing || `/dashboard/${j.shopId}`), 1600);
    } catch {
      setMsg("No internet. Please check your connection and try again.");
      setBusy(false);
    }
  };

  const wa = whatsappSalesLink("Hi Paytoken, my welcome link isn't working. Please send me a new one.");
  if (!info) return <main className="wl-page"><PaytokenLoader /></main>;
  return (
    <main className="wl-page">
      <div className="wl-card">
        <div className="wl-head">
          <Logo variant="onDark" height={34} />
          {info.state === "ok" && !done && info.kind === "staff" && (
            <>
              <h1>Hi {info.ownerName || "there"}! 👋</h1>
              <p>You&apos;ve been added to <b>{info.shopName}</b> as <b>{info.role}</b>. Set a password, then sign in any time with your mobile number and this password.</p>
            </>
          )}
          {info.state === "ok" && !done && info.kind !== "staff" && info.returning && (
            <>
              <h1>Set a new password</h1>
              <p>For <b>{info.shopName}</b>. Choose a new password and you&apos;re straight back in.</p>
            </>
          )}
          {info.state === "ok" && !done && info.kind !== "staff" && !info.returning && (
            <>
              <h1>Welcome, {info.ownerName || info.shopName}! 🎉</h1>
              <p>Your Paytoken account for <b>{info.shopName}</b> is ready. Just set a password and you&apos;re in.</p>
            </>
          )}
          {done && <h1>You&apos;re all set! 🎉</h1>}
          {info.state !== "ok" && !done && <h1>Welcome to Paytoken</h1>}
        </div>

        <div className="wl-body">
          {done === "other" && (
            <div className="wl-done" role="status">
              <CheckCircle2 size={48} />
              <p><b>Password saved for {info.ownerName || "this login"}.</b></p>
              <p className="muted" style={{ fontSize: 14 }}>{info.kind === "staff" ? `${info.ownerName || "They"} can now sign in on their own phone with ${info.phone || info.email} and this password.` : `They can now sign in with ${info.email} and this password.`} You are still signed in on this phone.</p>
              <a href="/dashboard" className="btn btn-red wl-go">Back to my dashboard</a>
            </div>
          )}
          {done === true && (
            <div className="wl-done" role="status">
              <CheckCircle2 size={48} />
              <p><b>Password saved.</b> Opening {info.shopName || "your shop"}…</p>
              {emailed && <p className="muted" style={{ fontSize: 14 }}>We&apos;ve also sent a welcome email to {info.email}.</p>}
            </div>
          )}

          {!done && info.state === "ok" && signedInAs && signedInAs.toLowerCase() !== String(info.email || "").toLowerCase() && (
            <p className="wl-note" role="note">ℹ️ This phone is signed in as <b>{signedInAs.endsWith("@staff.paytoken.app") ? signedInAs.split("@")[0] : signedInAs}</b>. You&apos;ll stay signed in. {info.kind === "staff" ? "Best: send this link to the staff member to open on their own phone." : ""}</p>
          )}
          {!done && info.state === "ok" && (
            <form onSubmit={save} className="wl-form">
              {info.kind === "staff" && info.phone ? (
                <label>Your mobile number (your login)
                  <input type="tel" value={info.phone} readOnly aria-readonly="true" className="wl-readonly" autoComplete="username" />
                </label>
              ) : (
                <label>Your login email
                  <input type="email" value={info.email} readOnly aria-readonly="true" className="wl-readonly" autoComplete="username" />
                </label>
              )}
              <label>Create a password
                <span className="wl-pw">
                  <input type={show ? "text" : "password"} value={pw} onChange={(e) => setPw(e.target.value)} minLength={8} maxLength={72} required autoComplete="new-password" autoFocus placeholder="At least 8 characters" />
                  <button type="button" onClick={() => setShow((s) => !s)} aria-label={show ? "Hide password" : "Show password"}>{show ? <EyeOff size={18} /> : <Eye size={18} />}</button>
                </span>
              </label>
              <label>Type it again
                <input type={show ? "text" : "password"} value={pw2} onChange={(e) => setPw2(e.target.value)} minLength={8} maxLength={72} required autoComplete="new-password" />
              </label>
              <p className="wl-hint">{pw.length >= 8 ? "✓ Good length" : `${Math.max(0, 8 - pw.length)} more character${8 - pw.length === 1 ? "" : "s"} needed`}{pw2 && pw === pw2 ? " · ✓ Passwords match" : ""}</p>
              {msg && <p className="err" role="alert" style={{ margin: 0 }}>{msg}</p>}
              <button className="btn btn-red wl-go" disabled={busy}>{busy ? (info.returning || info.kind === "staff" ? "Saving…" : "Setting up your shop…") : info.kind === "staff" ? "Set password & sign in" : info.returning ? "Save new password & sign in" : "Set password & open my shop"}</button>
              <p className="wl-te">పాస్‌వర్డ్ సెట్ చేసి మీ షాప్ తెరవండి · पासवर्ड सेट करें और अपनी दुकान खोलें</p>
            </form>
          )}

          {!done && info.state !== "ok" && (
            <div className="wl-form">
              <p style={{ marginTop: 0 }}>{info.state === "used" ? "This link was already used. Your password is set, so just sign in." : info.state === "expired" ? "This link has expired. Sign in, or tap \"Forgot password?\" on the sign-in page to get a new link by email." : info.state === "offline" ? "No internet. Please check your connection and open the link again." : "This link isn't valid. Please check you opened the full link."}</p>
              <a href="/login" className="btn btn-red wl-go">Go to sign in</a>
              {wa && <a href={wa} target="_blank" rel="noreferrer" className="btn wl-go" style={{ background: "#25d366", color: "#08321a" }}>WhatsApp Paytoken</a>}
              <HelpButton label="Tell us the problem" />
            </div>
          )}
        </div>
      </div>
    </main>
  );
}
