"use client";
import PasswordInput from "@/components/PasswordInput";
import { use, useCallback, useEffect, useState } from "react";
import Logo from "@/components/brand/Logo";
import { supabaseBrowser } from "@/lib/supabaseBrowser";
import { loginEmail } from "@/lib/staffLogin";
import HelpButton from "@/components/HelpButton";

// Every message in English · Telugu · Hindi, because staff phones are in any language.
const T = {
  checking: ["Checking…", "చెక్ చేస్తోంది…", "जाँच हो रही है…"],
  signInTitle: ["Sign in to mark attendance", "హాజరు కోసం సైన్ ఇన్ చేయండి", "हाज़िरी के लिए साइन इन करें"],
  phone: ["Mobile number", "మొబైల్ నంబర్", "मोबाइल नंबर"],
  password: ["Password", "పాస్‌వర్డ్", "पासवर्ड"],
  signIn: ["Sign in", "సైన్ ఇన్", "साइन इन"],
  wrong: ["Wrong mobile number or password.", "మొబైల్ నంబర్ లేదా పాస్‌వర్డ్ తప్పు.", "मोबाइल नंबर या पासवर्ड गलत है।"],
  entry: ["Mark entry", "ఎంట్రీ నమోదు", "एंट्री लगाएँ"],
  exit: ["Mark exit", "ఎగ్జిట్ నమోదు", "एग्ज़िट लगाएँ"],
  inDone: ["Entry marked", "ఎంట్రీ నమోదైంది", "एंट्री लग गई"],
  outDone: ["Exit marked", "ఎగ్జిట్ నమోదైంది", "एग्ज़िट लग गया"],
  working: ["You're at work since", "మీరు పనిలో ఉన్నారు, నుండి", "आप काम पर हैं, से"],
  doneToday: ["You've already marked your exit today. See you tomorrow!", "ఈరోజు ఎగ్జిట్ ఇప్పటికే నమోదైంది. రేపు కలుద్దాం!", "आज का एग्ज़िट लग चुका है। कल मिलते हैं!"],
  tooEarly: ["Too early. Entry opens at", "చాలా ముందుగా వచ్చారు. ఎంట్రీ మొదలయ్యేది", "बहुत जल्दी है। एंट्री खुलेगी"],
  shiftOver: ["Today's shift is over. It ended at", "ఈరోజు షిఫ్ట్ ముగిసింది. ముగిసిన సమయం", "आज की शिफ़्ट ख़त्म हो गई। ख़त्म हुई"],
  early: ["Your shift ends at {t}. If you leave now, today will NOT be counted.", "మీ షిఫ్ట్ {t}కి ముగుస్తుంది. ఇప్పుడు వెళితే ఈరోజు హాజరు లెక్కలోకి రాదు.", "आपकी शिफ़्ट {t} पर ख़त्म होती है। अभी जाने पर आज की हाज़िरी नहीं गिनी जाएगी।"],
  leaveAnyway: ["Leave anyway", "అయినా వెళ్తాను", "फिर भी जाऊँगा"],
  stay: ["Stay", "ఉంటాను", "रुकूँगा"],
  earlyDone: ["Exit marked early. Today is not counted.", "ముందుగా ఎగ్జిట్ అయ్యారు. ఈరోజు లెక్కలోకి రాదు.", "जल्दी एग्ज़िट। आज की हाज़िरी नहीं गिनी गई।"],
  late: ["Late by {n} min", "{n} నిమిషాలు ఆలస్యం", "{n} मिनट देर"],
  worked: ["Worked", "పని చేసిన సమయం", "काम किया"],
  notStaff: ["This login isn't staff at this shop.", "ఈ లాగిన్ ఈ షాప్ స్టాఫ్ కాదు.", "यह लॉगिन इस दुकान का स्टाफ़ नहीं है।"],
  signOut: ["Not you? Sign out", "మీరు కాదా? సైన్ అవుట్", "आप नहीं? साइन आउट"],
};
const L = (k, vars = {}) => T[k].map((s) => s.replace(/\{(\w+)\}/g, (_, v) => vars[v] ?? "")).join(" · ");
const hm = (min) => `${Math.floor(min / 60)}h ${min % 60}m`;
const clock = (d) => new Date(d).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit", timeZone: "Asia/Kolkata" });

// Staff scan the counter screen's QR with their own phone, then tap "Mark entry" or "Mark exit".
export default function Attend({ params }) {
  const { shopId } = use(params);
  const [st, setSt] = useState({ kind: "checking" });
  const [login, setLogin] = useState({ id: "", pw: "", err: "", busy: false });
  const [busy, setBusy] = useState(false);
  const [qr] = useState(() => (typeof window === "undefined" ? {} : (() => { const q = new URLSearchParams(window.location.search); return { slot: Number(q.get("t")), code: q.get("c") || "" }; })()));

  const call = useCallback(async (action, extra = {}) => {
    const { data } = await supabaseBrowser().auth.getSession();
    if (!data.session) return setSt({ kind: "login" });
    const r = await fetch(`/api/shops/${shopId}/attendance`, {
      method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${data.session.access_token}` },
      body: JSON.stringify({ ...qr, action, ...extra }),
    }).catch(() => null);
    if (!r) return setSt({ kind: "error", text: "No internet. Please try again." });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) return setSt({ kind: j.code === "notStaff" ? "notStaff" : "error", text: j.error || "Something went wrong." });
    setSt({ kind: "ready", ...j });
  }, [shopId, qr]);
  useEffect(() => { call("status"); }, [call]);

  const signIn = async (e) => {
    e.preventDefault();
    setLogin({ ...login, busy: true, err: "" });
    const { error } = await supabaseBrowser().auth.signInWithPassword({ email: loginEmail(login.id), password: login.pw });
    if (error) return setLogin({ ...login, busy: false, err: L("wrong") });
    setLogin({ id: "", pw: "", err: "", busy: false });
    setSt({ kind: "checking" });
    call("status");
  };
  const act = async (action, extra) => { setBusy(true); await call(action, extra); setBusy(false); };
  const signOut = async () => { await supabaseBrowser().auth.signOut({ scope: "local" }); setSt({ kind: "login" }); };

  const s = st;
  const icon = s.kind === "ready" ? (s.done === "in" ? "✅" : s.done === "out" ? "👋" : s.canOut ? "🟢" : s.why ? "⏸️" : "🕘") : { checking: "⏳", login: "🔑", error: "⚠️", notStaff: "⚠️" }[s.kind];
  return (
    <main className="wrap" style={{ maxWidth: 460, padding: "32px 16px", textAlign: "center", display: "grid", gap: 14 }}>
      <Logo variant="onLight" height={36} style={{ margin: "0 auto" }} />
      <div style={{ fontSize: 60 }} aria-hidden="true">{icon}</div>
      {s.kind === "checking" && <p className="muted">{L("checking")}</p>}

      {s.kind === "login" && (
        <form className="card" onSubmit={signIn} style={{ display: "grid", gap: 10, textAlign: "left" }}>
          <h1 style={{ fontSize: 20, margin: 0 }}>{L("signInTitle")}</h1>
          <label>{L("phone")}<input type="text" inputMode="tel" required autoComplete="username" value={login.id} onChange={(e) => setLogin({ ...login, id: e.target.value })} placeholder="9876543210" style={{ width: "100%" }} /></label>
          <label>{L("password")}<PasswordInput required autoComplete="current-password" value={login.pw} onChange={(e) => setLogin({ ...login, pw: e.target.value })} style={{ width: "100%" }} /></label>
          {login.err && <p className="err" role="alert" style={{ margin: 0 }}>{login.err}</p>}
          <button className="btn-red" disabled={login.busy}>{login.busy ? "…" : L("signIn")}</button>
        </form>
      )}

      {s.kind === "ready" && (
        <div className="card" role="status" style={{ display: "grid", gap: 12 }}>
          {s.shop && <div className="muted">{s.shop}</div>}
          {s.done === "in" && <><h1 style={{ fontSize: 24, margin: 0 }}>{L("inDone")}</h1><p style={{ fontSize: 22, margin: 0 }}><b>{clock(s.at)}</b></p>{s.late > 0 && <p className="err" style={{ margin: 0 }}>{L("late", { n: s.late })}</p>}</>}
          {s.done === "out" && <><h1 style={{ fontSize: 24, margin: 0 }}>{s.early ? L("earlyDone") : L("outDone")}</h1><p style={{ fontSize: 20, margin: 0 }}><b>{clock(s.at)}</b> · {L("worked")}: <b>{hm(s.minutes || 0)}</b></p></>}
          {!s.done && s.canOut && s.today && <p style={{ fontSize: 18, margin: 0 }}>{L("working")} <b>{clock(s.today.in_at)}</b></p>}
          {!s.done && s.why === "doneToday" && <p style={{ margin: 0 }}>{L("doneToday")}</p>}
          {s.why === "tooEarly" && <p style={{ margin: 0 }}>{L("tooEarly")} <b>{s.opensAt}</b></p>}
          {s.why === "shiftOver" && <p style={{ margin: 0 }}>{L("shiftOver")} <b>{s.endedAt}</b></p>}

          {s.confirmEarly ? (
            <div className="ad-notice tone-warn" style={{ display: "grid", gap: 10 }}>
              <b>{L("early", { t: s.endsAt })}</b>
              <div className="row" style={{ gap: 8, justifyContent: "center" }}>
                <button type="button" className="btn" onClick={() => setSt({ ...s, confirmEarly: false })}>{L("stay")}</button>
                <button type="button" className="btn btn-red" disabled={busy} onClick={() => act("out", { early: true })}>{L("leaveAnyway")}</button>
              </div>
            </div>
          ) : (
            <>
              {s.canIn && <button type="button" className="btn btn-red" style={{ minHeight: 56, fontSize: 20 }} disabled={busy} onClick={() => act("in")}>{L("entry")}</button>}
              {s.canOut && !s.done && <button type="button" className="btn btn-red" style={{ minHeight: 56, fontSize: 20 }} disabled={busy} onClick={() => act("out")}>{L("exit")}</button>}
            </>
          )}
          <button type="button" className="btn-soft" style={{ fontSize: 13 }} onClick={signOut}>{L("signOut")}</button>
        </div>
      )}

      {s.kind === "notStaff" && <div className="card"><p className="err" role="alert">{L("notStaff")}</p><button type="button" className="btn-soft" onClick={signOut}>{L("signOut")}</button></div>}
      {s.kind === "error" && <p className="err" role="alert">{s.text}</p>}
      <p style={{ margin: 0 }}><HelpButton who="owner" shopId={shopId} label="Help · సహాయం · मदद" /></p>
    </main>
  );
}
