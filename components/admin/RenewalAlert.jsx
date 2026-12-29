"use client";
import { useCallback, useEffect, useState } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import { BellRing, MessageCircle, Send, IndianRupee, X, CheckCircle2, Pause, Clock3 } from "lucide-react";
import { useAdminApi } from "./useAdminApi";
import { waTo } from "./welcome";
import { Badge } from "./ui";
import { renewalMessage, whenText, niceDate } from "@/lib/renewal";
import { rupees } from "@/lib/format";

const KEY = "pt_renewal_snooze";
// { day, ids }: clients the team said "remind me later" for today (they come back tomorrow).
const readSnooze = () => { try { return JSON.parse(localStorage.getItem(KEY) || "{}"); } catch { return {}; } };

// Popup on every team page: clients whose plan ends within 3 days or has ended.
// One tap opens WhatsApp with the reminder written; "Later" hides it until tomorrow
// (it comes back sooner if a new client joins the list).
export default function RenewalAlert() {
  const api = useAdminApi("/api/admin/renewals");
  const clientsApi = useAdminApi("/api/admin/clients");
  const [d, setD] = useState(null);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState("");
  const [note, setNote] = useState("");
  const [snoozed, setSnoozed] = useState([]);

  const load = useCallback(async () => {
    const r = await api("GET");
    if (!r.ok) return;
    setD(r);
    const pending = r.clients.filter((c) => !c.reminded);
    const snooze = readSnooze();
    setSnoozed(snooze.day === r.today ? snooze.ids || [] : []);
    const snoozedAll = snooze.day === r.today && pending.every((c) => (snooze.ids || []).includes(c.id));
    // Opens by itself only on the Overview page, once per visit; elsewhere the bell shows the count.
    let shown = false;
    try { shown = sessionStorage.getItem("pt_renewal_shown") === r.today; } catch { /* ignore */ }
    const onOverview = typeof window !== "undefined" && /^\/admin\/?$/.test(window.location.pathname);
    if (pending.length && !snoozedAll && onOverview && !shown) {
      setOpen(true);
      try { sessionStorage.setItem("pt_renewal_shown", r.today); } catch { /* ignore */ }
    }
  }, [api]);
  useEffect(() => { load(); }, [load]);
  useEffect(() => {
    const show = () => setOpen(true);
    window.addEventListener("pt:renewals", show);
    return () => window.removeEventListener("pt:renewals", show);
  }, []);

  if (!d || !d.clients.length) return null;
  const pending = d.clients.filter((c) => !c.reminded);
  const waiting = pending.filter((c) => !snoozed.includes(c.id)); // the bell counts only these

  const saveSnooze = (ids) => {
    try { localStorage.setItem(KEY, JSON.stringify({ day: d.today, ids })); } catch { /* ignore */ }
    setSnoozed(ids);
  };
  const later = () => { saveSnooze([...new Set([...snoozed, ...pending.map((c) => c.id)])]); setOpen(false); };
  const laterOne = (c) => { saveSnooze([...new Set([...snoozed, c.id])]); setNote(`OK, ${c.name} will come back tomorrow.`); };
  const sendByPhone = async (c) => {
    window.open(waTo(c.owner_phone, renewalMessage(c, d.contact)), "_blank", "noopener");
    setBusy(c.id);
    await clientsApi("POST", { shopId: c.id, action: "reminded" });
    setBusy("");
    load();
  };
  const pauseNow = async (c) => {
    if (!confirm(`Pause ${c.name}? Customers can't order by QR until you resume them. Menu and data are kept.`)) return;
    setBusy(c.id);
    const r = await clientsApi("POST", { shopId: c.id, action: "pause" });
    setBusy("");
    setNote(r.ok ? `${c.name} is paused. Resume them from Clients once they pay.` : r.error || "Could not pause.");
    load();
  };
  const sendByApi = async (c) => {
    setBusy(c.id);
    const r = await clientsApi("POST", { shopId: c.id, action: "sendReminder" });
    setBusy("");
    setNote(r.ok ? `Reminder sent to ${c.name} on WhatsApp.` : r.error);
    load();
  };

  return (
    <>
      <button type="button" className="ad-icon-btn ad-bell" aria-label={`${d.clients.length} plans to renew`} onClick={() => setOpen(true)}>
        <BellRing size={18} />{waiting.length > 0 && <span>{waiting.length}</span>}
      </button>
      {open && typeof document !== "undefined" && createPortal(
        <div className="ad-modal-wrap" onClick={(e) => { if (e.target === e.currentTarget) setOpen(false); }} role="dialog" aria-modal="true" aria-labelledby="renew-title">
          <div className="ad-modal">
            <div className="ad-modal-head">
              <BellRing size={20} />
              <div>
                <h2 id="renew-title">Plans ending soon</h2>
                <p>{pending.length ? `${pending.length} client${pending.length === 1 ? "" : "s"} not reminded yet. Send them a WhatsApp reminder.` : "Everyone here has been reminded."}</p>
              </div>
              <button type="button" className="ad-icon-btn" aria-label="Close" onClick={() => setOpen(false)}><X size={18} /></button>
            </div>
            {note && <div className="ad-notice tone-info" style={{ margin: "0 18px" }}>{note}</div>}
            <ul className="ad-list ad-modal-list">
              {d.clients.map((c) => (
                <li key={c.id} className={snoozed.includes(c.id) && !c.reminded ? "ad-snoozed" : ""}>
                  <span style={{ minWidth: 0 }}>
                    <strong>{c.name}</strong>
                    <span className="ad-muted" style={{ display: "block", fontSize: 13 }}>
                      <Badge tone={c.days_left < 0 ? "red" : "amber"}>{whenText(c.days_left)}</Badge> {niceDate(c.paid_until)}{c.plan_amount ? ` · ${rupees(c.plan_amount)}` : ""}
                    </span>
                    {c.reminded && <span className="ad-ok-line"><CheckCircle2 size={13} /> Reminded {c.renewal_reminded_at ? new Date(c.renewal_reminded_at).toLocaleDateString("en-IN", { day: "numeric", month: "short" }) : ""}{c.renewal_reminded_by ? ` · ${c.renewal_reminded_by}` : ""}</span>}
                    {snoozed.includes(c.id) && !c.reminded && <span className="ad-muted" style={{ display: "block", fontSize: 12 }}><Clock3 size={12} /> Reminding you again tomorrow</span>}
                    {!c.owner_phone && <span className="ad-muted" style={{ display: "block", fontSize: 12 }}>No WhatsApp number saved. Add it in Clients → Edit.</span>}
                  </span>
                  <span className="ad-actions" style={{ justifyContent: "flex-end" }}>
                    <button className="ad-btn small whatsapp" disabled={busy === c.id || !c.owner_phone} onClick={() => sendByPhone(c)}><MessageCircle size={14} /> {c.reminded ? "Send again" : "Send reminder"}</button>
                    {d.whatsappApi && c.owner_phone && !c.reminded && <button className="ad-btn small" disabled={busy === c.id} onClick={() => sendByApi(c)}><Send size={14} /> Auto-send</button>}
                    {c.days_left < 0 && <button className="ad-btn small danger" disabled={busy === c.id} onClick={() => pauseNow(c)}><Pause size={14} /> Pause</button>}
                    {!c.reminded && !snoozed.includes(c.id) && <button className="ad-btn small" disabled={busy === c.id} onClick={() => laterOne(c)}><Clock3 size={14} /> Remind me later</button>}
                    <Link className="ad-btn small success" href={`/admin/clients?pay=${c.id}`} onClick={() => setOpen(false)}><IndianRupee size={14} /> Paid</Link>
                  </span>
                </li>
              ))}
            </ul>
            <div className="ad-modal-foot">
              <span className="ad-muted" style={{ fontSize: 12 }}>{d.whatsappApi ? "Reminders also go out automatically at 10 am, 3 days before." : "Tip: once WhatsApp Business API is set up, reminders go out automatically 3 days before."}</span>
              <button className="ad-btn" onClick={later}>Remind me later (all)</button>
            </div>
          </div>
        </div>,
        document.body, // drawn above the whole page, not inside the top bar (which cut it off)
      )}
    </>
  );
}
