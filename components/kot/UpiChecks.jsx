"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { supabaseBrowser } from "@/lib/supabaseBrowser";
import { indiaTime, rupees } from "@/lib/format";
import { playChime } from "@/lib/kotAlert";
import { useTr } from "@/components/owner/OwnerShell";

async function api(shopId, method, body) {
  const { data } = await supabaseBrowser().auth.getSession();
  const res = await fetch(`/api/shops/${shopId}/upi-check`, {
    method, cache: "no-store",
    headers: { Authorization: `Bearer ${data.session?.access_token || ""}`, ...(body ? { "Content-Type": "application/json" } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(json.error || "Something went wrong. Please try again.");
  return json;
}

// Kitchen screen, shops on "Use my own UPI ID": each UPI payment waits here until staff check the soundbox or
// UPI app and tap Received (then the token is given) or Not received. Rings when a new one comes in.
export default function UpiChecks({ shopId, onDone }) {
  const tr = useTr();
  const [checks, setChecks] = useState([]);
  const [busy, setBusy] = useState("");
  const [msg, setMsg] = useState(null);
  const known = useRef(null);

  const load = useCallback(async () => {
    const j = await api(shopId, "GET").catch(() => null);
    if (!j) return;
    const list = j.checks || [];
    if (known.current && list.some((c) => !c.late && !known.current.has(c.id))) playChime();
    known.current = new Set(list.map((c) => c.id));
    setChecks(list);
  }, [shopId]);

  useEffect(() => {
    load();
    const sb = supabaseBrowser();
    const channel = sb.channel(`upi-${shopId}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "orders", filter: `shop_id=eq.${shopId}` }, load)
      .subscribe();
    const poll = setInterval(load, 5000);
    return () => { sb.removeChannel(channel); clearInterval(poll); };
  }, [shopId, load]);

  const answer = async (c, received) => {
    if (!received && !confirm(tr("Mark ₹{amount} (code {code}) as NOT received? The customer is told to pay again or at the counter.", { amount: c.amount, code: c.code }))) return;
    setBusy(c.id); setMsg(null);
    try {
      const r = await api(shopId, "POST", { orderId: c.id, received });
      setMsg({ ok: true, text: received ? tr("Received. Token #{token} given.", { token: r.token }) : tr("Marked not received.") });
      await load(); onDone?.();
    } catch (e) { setMsg({ ok: false, text: e.message }); }
    setBusy("");
  };

  if (!checks.length && !msg) return null;
  return (
    <section className="upi-checks" aria-label={tr("UPI payments to check")}>
      <h3>💳 {tr("UPI payments to check")}</h3>
      <p className="upi-checks-help">{tr("Tap Received only after your soundbox says it or you see it in your UPI app. Never trust the customer's phone screen.")}</p>
      {checks.map((c) => (
        <div key={c.id} className={`upi-check${c.late ? " upi-check-late" : ""}`}>
          <div className="upi-check-main">
            <strong className="upi-check-amt">{rupees(c.amount)}</strong>
            <span className="upi-check-code">{tr("Note")}: <b>Paytoken {c.code}</b></span>
            <span className="upi-check-items">{c.table ? `${tr("Table")} ${c.table} · ` : ""}{c.items}</span>
            <span className="upi-check-time">{indiaTime(c.created_at)}{c.late ? ` · ${tr("time over, confirm only if the money came")}` : ""}</span>
          </div>
          <div className="upi-check-btns">
            <button className="btn upi-yes" onClick={() => answer(c, true)} disabled={!!busy}>{busy === c.id ? "…" : `✅ ${tr("Received")}`}</button>
            <button className="btn-soft upi-no" onClick={() => answer(c, false)} disabled={!!busy}>❌ {tr("Not received")}</button>
          </div>
        </div>
      ))}
      {msg && <p role="status" className={msg.ok ? "okmsg" : "err"} style={{ margin: 0 }}>{msg.text}</p>}
    </section>
  );
}
