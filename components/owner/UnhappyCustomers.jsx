"use client";
import { useCallback, useEffect, useState } from "react";
import { supabaseBrowser } from "@/lib/supabaseBrowser";
import { indiaToday, indiaTime } from "@/lib/format";
import { useTr } from "@/components/owner/OwnerShell";

// Feedback rescue: customers who tapped 👎 today and yesterday, only for the owner and manager. One tap sends a
// sorry message to their token page (and phone, if they allowed alerts), before it turns into a bad Google review.
export default function UnhappyCustomers({ shop }) {
  const tr = useTr();
  const [list, setList] = useState(null);
  const [busy, setBusy] = useState("");
  const [msg, setMsg] = useState("");
  const load = useCallback(async () => {
    const today = indiaToday();
    const y = new Date(`${today}T12:00:00Z`); y.setUTCDate(y.getUTCDate() - 1);
    const { data, error } = await supabaseBrowser().from("orders").select("id, token, feedback_note, paid_at, shop_msgs, day")
      .eq("shop_id", shop.id).eq("feedback", "down").in("day", [today, y.toISOString().slice(0, 10)]).order("paid_at", { ascending: false }).limit(20);
    setList(error ? [] : data || []);
  }, [shop.id]);
  useEffect(() => { if (["owner", "manager"].includes(shop.role || "owner")) load(); }, [load, shop.role]);
  if (!list?.length) return null;

  const sorry = async (o) => {
    setBusy(o.id); setMsg("");
    const { data } = await supabaseBrowser().auth.getSession();
    const r = await fetch(`/api/shops/${shop.id}/orders/${o.id}/message`, {
      method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${data.session?.access_token || ""}` }, body: JSON.stringify({ key: "sorry" }),
    }).catch(() => null);
    const j = r ? await r.json().catch(() => ({})) : {};
    setBusy("");
    setMsg(r?.ok ? (j.pushed ? tr("✓ Sorry sent to the customer's phone and token page.") : tr("✓ Sorry shown on the customer's token page.")) : tr(j.error || "Something went wrong."));
    load();
  };

  return (
    <section className="card unhappy" aria-label={tr("Unhappy customers")}>
      <h3 style={{ margin: 0 }}>😟 {tr("Unhappy customers")} <span className="unhappy-n">{list.length}</span></h3>
      <p className="muted" style={{ margin: 0, fontSize: 14 }}>{tr("Only you see these. Say sorry now, so they come back instead of writing a bad review.")}</p>
      <ul>
        {list.map((o) => {
          const sent = (Array.isArray(o.shop_msgs) ? o.shop_msgs : []).some((m) => m.key === "sorry");
          return (
            <li key={o.id}>
              <div>
                <strong>#{o.token}</strong> <small className="muted">{o.day === indiaToday() ? tr("today") : tr("yesterday")} · {indiaTime(o.paid_at)}</small>
                <p>{o.feedback_note ? `“${o.feedback_note}”` : tr("No comment, just 👎")}</p>
              </div>
              {sent ? <span className="okmsg">✓ {tr("Sorry sent")}</span>
                : <button type="button" className="btn-soft" disabled={busy === o.id} onClick={() => sorry(o)}>🙏 {tr("Say sorry")}</button>}
            </li>
          );
        })}
      </ul>
      {msg && <p role="status" className={msg.startsWith("✓") ? "okmsg" : "err"} style={{ margin: 0 }}>{msg}</p>}
    </section>
  );
}
