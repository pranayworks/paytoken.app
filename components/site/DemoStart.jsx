"use client";
import { useEffect, useRef, useState } from "react";
import { supabaseBrowser } from "@/lib/supabaseBrowser";

const DEMO_SHOP = "de300000-0000-4000-8000-000000000001";
const DEMO_EMAIL = "demo-owner@paytoken.app";

// "Open the demo": signs this browser in to the shared demo login, then opens the sample shop's dashboard.
export default function DemoStart() {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  const open = async () => {
    setBusy(true); setErr("");
    try {
      const sb = supabaseBrowser();
      const { data: s } = await sb.auth.getSession();
      const mine = s.session?.user?.email;
      if (mine && mine !== DEMO_EMAIL) {
        if (!window.confirm(`You're signed in as ${mine.replace(/@staff\.paytoken\.app$/, "")}. Opening the demo signs you out on this browser. Continue?`)) { setBusy(false); return; }
        await sb.auth.signOut({ scope: "local" }).catch(() => {});
      }
      if (mine !== DEMO_EMAIL) {
        const r = await fetch("/api/demo", { method: "POST" });
        const j = await r.json().catch(() => ({}));
        if (!r.ok || !j.tokenHash) throw new Error(j.error || "The demo couldn't open right now. Please try again in a minute.");
        const { error } = await sb.auth.verifyOtp({ token_hash: j.tokenHash, type: "magiclink" });
        if (error) throw new Error("The demo couldn't open right now. Please try again in a minute.");
      }
      window.location.href = `/dashboard/${DEMO_SHOP}`;
    } catch (e) {
      setErr(e.message || "The demo couldn't open right now. Please try again.");
      setBusy(false);
    }
  };

  // /demo?go=1 (the demo shop's own link, shared or bookmarked): open it straight away.
  const auto = useRef(false);
  useEffect(() => {
    if (auto.current) return;
    auto.current = true;
    if (new URLSearchParams(window.location.search).get("go") === "1") open();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className="card demo-start">
      <button type="button" className="btn btn-red demo-start-btn" onClick={open} disabled={busy}>
        {busy ? "Opening the demo…" : "▶ Open the owner dashboard"}
      </button>
      <a className="btn" href={`/s/${DEMO_SHOP}`} target="_blank" rel="noreferrer">📱 Order as a customer</a>
      {err && <p className="err" role="alert" style={{ margin: 0 }}>{err}</p>}
      <p className="muted" style={{ margin: 0, fontSize: 14 }}>డెమో చూడటానికి పై బటన్ నొక్కండి · डेमो देखने के लिए ऊपर का बटन दबाएँ</p>
    </div>
  );
}
