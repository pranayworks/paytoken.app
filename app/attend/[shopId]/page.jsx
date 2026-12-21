"use client";
import { use, useEffect, useState } from "react";
import Logo from "@/components/brand/Logo";
import { supabaseBrowser } from "@/lib/supabaseBrowser";

const T = {
  checking: ["Saving…", "సేవ్ అవుతోంది…", "सेव हो रहा है…"],
  in: ["Checked in", "హాజరు నమోదైంది", "हाज़िरी लग गई"],
  out: ["Checked out", "బయటకు వెళ్ళారు", "चेक-आउट हो गया"],
  already: ["You're already checked in", "మీరు ఇప్పటికే చెక్-ఇన్ అయ్యారు", "आप पहले से चेक-इन हैं"],
  login: ["Sign in with your staff login to mark attendance.", "హాజరు కోసం మీ స్టాఫ్ లాగిన్‌తో సైన్ ఇన్ చేయండి.", "हाज़िरी के लिए अपने स्टाफ़ लॉगिन से साइन इन करें।"],
  signIn: ["Sign in", "సైన్ ఇన్", "साइन इन"],
  worked: ["Worked", "పని చేసిన సమయం", "काम किया"],
};
const say = (k) => T[k].join(" · ");
const hm = (min) => `${Math.floor(min / 60)}h ${min % 60}m`;
const clock = (d) => new Date(d).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit", timeZone: "Asia/Kolkata" });

// Staff scan the counter screen's QR with their own phone: first scan of the day checks in, the next checks out.
export default function Attend({ params }) {
  const { shopId } = use(params);
  const [state, setState] = useState({ kind: "checking" });

  useEffect(() => {
    (async () => {
      const q = new URLSearchParams(window.location.search);
      const { data } = await supabaseBrowser().auth.getSession();
      if (!data.session) return setState({ kind: "login", next: `${window.location.pathname}${window.location.search}` });
      const r = await fetch(`/api/shops/${shopId}/attendance`, {
        method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${data.session.access_token}` },
        body: JSON.stringify({ slot: Number(q.get("t")), code: q.get("c") || "" }),
      });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) return setState({ kind: "error", text: j.error || "Something went wrong." });
      setState({ kind: j.action, ...j });
    })().catch(() => setState({ kind: "error", text: "No internet. Please try again." }));
  }, [shopId]);

  const big = { in: "✅", out: "👋", already: "✅", error: "⚠️", checking: "⏳", login: "🔑" }[state.kind];
  return (
    <main className="wrap" style={{ maxWidth: 440, padding: "40px 16px", textAlign: "center", display: "grid", gap: 14 }}>
      <Logo variant="onLight" height={36} style={{ margin: "0 auto" }} />
      <div style={{ fontSize: 64 }} aria-hidden="true">{big}</div>
      {state.kind === "checking" && <p className="muted">{say("checking")}</p>}
      {(state.kind === "in" || state.kind === "already") && (
        <div className="card" role="status"><h1 style={{ fontSize: 24, margin: 0 }}>{say(state.kind)}</h1><p style={{ fontSize: 20, margin: "8px 0 0" }}>{clock(state.at)}{state.shop ? ` · ${state.shop}` : ""}</p></div>
      )}
      {state.kind === "out" && (
        <div className="card" role="status"><h1 style={{ fontSize: 24, margin: 0 }}>{say("out")}</h1><p style={{ fontSize: 20, margin: "8px 0 0" }}>{clock(state.at)} · {say("worked")}: <b>{hm(state.minutes || 0)}</b></p></div>
      )}
      {state.kind === "login" && (
        <div className="card"><p>{say("login")}</p><a className="btn btn-red" href={`/login?next=${encodeURIComponent(state.next)}`}>{say("signIn")}</a></div>
      )}
      {state.kind === "error" && <p className="err" role="alert">{state.text}</p>}
    </main>
  );
}
