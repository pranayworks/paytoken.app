"use client";
import { useCallback, useEffect, useState } from "react";
import { LifeBuoy, CheckCircle2, RotateCcw, MessageCircle, Phone } from "lucide-react";
import AdminShell from "@/components/admin/AdminShell";
import { Panel, Empty, Badge } from "@/components/admin/ui";
import { useOwner } from "@/components/owner/useOwner";
import { supabaseBrowser } from "@/lib/supabaseBrowser";

const WHO = { customer: "Customer", owner: "Shop owner", staff: "Staff", visitor: "Website visitor" };
const when = (d) => new Date(d).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit", timeZone: "Asia/Kolkata" });

// Problems sent with the Help button by customers, shop owners and staff. Each one was also emailed to you.
export default function HelpAdmin() {
  const user = useOwner();
  const [status, setStatus] = useState("open");
  const [d, setD] = useState(null);
  const [err, setErr] = useState("");
  const api = useCallback(async (method, body, q = "") => {
    const { data } = await supabaseBrowser().auth.getSession();
    const r = await fetch(`/api/help${q}`, { method, headers: { "Content-Type": "application/json", Authorization: `Bearer ${data.session?.access_token || ""}` }, body: body ? JSON.stringify(body) : undefined, cache: "no-store" });
    return { ok: r.ok, status: r.status, ...(await r.json().catch(() => ({}))) };
  }, []);
  const load = useCallback(async () => {
    const r = await api("GET", null, `?status=${status}`);
    if (r.status === 403) return setErr("This page is only for the Paytoken team.");
    setD(r); setErr("");
  }, [api, status]);
  useEffect(() => { if (user) load(); }, [user, load]);
  const mark = async (id, s) => { await api("PATCH", { id, status: s }); load(); window.dispatchEvent(new Event("pt-counts")); };

  return (
    <AdminShell title="Help requests" subtitle="Problems sent with the Help button. Each one was also emailed to you.">
      {err && <p className="err">{err}</p>}
      {d?.setup === "missing" && <div className="ad-notice tone-warn">Run database update 037 to turn on Help requests.</div>}
      <div className="ad-seg" role="group" aria-label="Show" style={{ marginBottom: 12 }}>
        {[["open", `Open${d?.open ? ` (${d.open})` : ""}`], ["solved", "Solved"], ["all", "All"]].map(([k, l]) => <button key={k} type="button" aria-pressed={status === k} onClick={() => setStatus(k)}>{l}</button>)}
      </div>
      <Panel title={status === "open" ? "Waiting for you" : status === "solved" ? "Solved" : "All requests"} icon={LifeBuoy}>
        {!d ? <p className="ad-muted">Loading…</p> : !d.requests?.length ? <Empty icon={CheckCircle2} title={status === "open" ? "Nothing waiting" : "None yet"}>When someone taps Help and sends a problem, it shows here.</Empty> : (
          <div style={{ display: "grid", gap: 12 }}>
            {d.requests.map((r) => (
              <article key={r.id} style={{ display: "grid", gap: 8, padding: 14, border: "1px solid var(--ad-line)", borderRadius: 12 }}>
                <div style={{ display: "flex", flexWrap: "wrap", gap: 8, alignItems: "center" }}>
                  <Badge tone={r.status === "open" ? "red" : "green"}>{r.status === "open" ? "Open" : "Solved"}</Badge>
                  <Badge tone="blue">{r.topic_label}</Badge>
                  <b>{WHO[r.who] || r.who}{r.name ? ` · ${r.name}` : ""}</b>
                  {r.shop_name && <span className="ad-muted">· {r.shop_name}</span>}
                  <span className="ad-muted" style={{ marginLeft: "auto", fontSize: 13 }}>{when(r.created_at)}</span>
                </div>
                <p style={{ margin: 0, whiteSpace: "pre-wrap", fontSize: 15 }}>{r.message}</p>
                <div className="ad-muted" style={{ fontSize: 13 }}>{[r.phone && `📱 ${r.phone}`, r.email && `✉️ ${r.email}`, r.order_id && `Order ${r.order_id.slice(0, 8)}`, r.page && `Page ${r.page}`].filter(Boolean).join(" · ")}</div>
                <div className="ad-actions">
                  {r.phone && <a className="ad-btn small whatsapp" target="_blank" rel="noreferrer" href={`https://wa.me/91${r.phone}?text=${encodeURIComponent(`Hi${r.name ? ` ${r.name}` : ""}, this is Paytoken about your message: "${r.message.slice(0, 80)}"`)}`}><MessageCircle size={14} /> WhatsApp</a>}
                  {r.phone && <a className="ad-btn small" href={`tel:+91${r.phone}`}><Phone size={14} /> Call</a>}
                  {r.email && <a className="ad-btn small" href={`mailto:${r.email}?subject=${encodeURIComponent("Paytoken: about your message")}`}>Email</a>}
                  {r.shop_id && <a className="ad-btn small" href={`/admin/clients?pay=${r.shop_id}`}>Open client</a>}
                  {r.status === "open"
                    ? <button className="ad-btn small success" onClick={() => mark(r.id, "solved")}><CheckCircle2 size={14} /> Mark solved</button>
                    : <button className="ad-btn small" onClick={() => mark(r.id, "open")}><RotateCcw size={14} /> Reopen</button>}
                </div>
              </article>
            ))}
          </div>
        )}
      </Panel>
    </AdminShell>
  );
}
