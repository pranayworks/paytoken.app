"use client";
import { useCallback, useEffect, useState } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import { BellRing, MessageCircle, Send, IndianRupee, X, CheckCircle2, Pause, Clock3, Smartphone, UserPlus, ShieldCheck, LifeBuoy, CalendarClock, MapPin } from "lucide-react";
import { getPushSub, pushSupported } from "@/lib/pushClient";
import { useAdminApi } from "./useAdminApi";
import { waTo } from "./welcome";
import { Badge } from "./ui";
import { renewalMessage, whenText, niceDate } from "@/lib/renewal";
import { rupees } from "@/lib/format";

const KEY = "pt_renewal_snooze";
// { day, ids }: clients the team said "remind me later" for today (they come back tomorrow).
const readSnooze = () => { try { return JSON.parse(localStorage.getItem(KEY) || "{}"); } catch { return {}; } };
const PUSH_KEY = "pt_team_push"; // this phone's alert address, when team alerts are on here
const ICONS = { lead: UserPlus, kyc: ShieldCheck, help: LifeBuoy, follow: CalendarClock, visit: MapPin };
const ago = (at) => {
  const m = Math.round((Date.now() - new Date(at).getTime()) / 60000);
  if (!Number.isFinite(m) || m < 0) return "";
  if (m < 1) return "just now";
  if (m < 60) return `${m} min ago`;
  if (m < 1440) return `${Math.round(m / 60)} h ago`;
  return new Date(at).toLocaleDateString("en-IN", { day: "numeric", month: "short" });
};

// Popup on every team page: clients whose plan ends within 3 days or has ended.
// One tap opens WhatsApp with the reminder written; "Later" hides it until tomorrow
// (it comes back sooner if a new client joins the list).
export default function RenewalAlert() {
  const api = useAdminApi("/api/admin/renewals");
  const clientsApi = useAdminApi("/api/admin/clients");
  const bellApi = useAdminApi("/api/admin/bell");
  const pushApi = useAdminApi("/api/admin/push");
  const [feed, setFeed] = useState({ items: [], count: 0 });
  const [pushOn, setPushOn] = useState(false);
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
  // Updates (demo requests, verifications, Help, follow-ups, visits): checked now and every minute while open.
  const loadFeed = useCallback(async () => {
    const r = await bellApi("GET", null, `?t=${Date.now()}`);
    if (r.ok) setFeed({ items: r.items || [], count: r.count || 0 });
  }, [bellApi]);
  useEffect(() => {
    loadFeed();
    const t = setInterval(() => { if (document.visibilityState === "visible") loadFeed(); }, 60000);
    const back = () => { if (document.visibilityState === "visible") loadFeed(); };
    document.addEventListener("visibilitychange", back);
    return () => { clearInterval(t); document.removeEventListener("visibilitychange", back); };
  }, [loadFeed]);
  useEffect(() => { try { setPushOn(!!localStorage.getItem(PUSH_KEY) && Notification.permission === "granted"); } catch { /* ignore */ } }, []);
  const togglePush = async () => {
    setNote("");
    if (pushOn) {
      let endpoint = ""; try { endpoint = localStorage.getItem(PUSH_KEY) || ""; localStorage.removeItem(PUSH_KEY); } catch { /* ignore */ }
      if (endpoint) await pushApi("DELETE", { endpoint });
      setPushOn(false); setNote("Phone alerts are off on this device.");
      return;
    }
    if (!pushSupported()) { setNote("This browser can't show alerts. Open Paytoken admin in Chrome on your phone."); return; }
    const sub = await getPushSub({ ask: true, timeoutMs: 15000 });
    if (!sub) { setNote(typeof Notification !== "undefined" && Notification.permission === "denied" ? "Notifications are blocked for this site. Allow them in the browser's site settings, then try again." : "Could not turn on alerts. Please try again."); return; }
    const r = await pushApi("POST", { sub, device: navigator.userAgent.slice(0, 80), test: true });
    if (!r.ok) { setNote(r.error || "Could not turn on alerts."); return; }
    try { localStorage.setItem(PUSH_KEY, sub.endpoint); } catch { /* ignore */ }
    setPushOn(true);
    setNote(r.testFailed ? "Alerts are on, but the test alert did not arrive. Check the phone's notification settings." : "Phone alerts are on. A test alert was sent to this device.");
  };
  useEffect(() => {
    const show = () => setOpen(true);
    window.addEventListener("pt:renewals", show);
    return () => window.removeEventListener("pt:renewals", show);
  }, []);

  const clients = d?.clients || [];
  const pending = clients.filter((c) => !c.reminded);
  const waiting = pending.filter((c) => !snoozed.includes(c.id)); // the bell counts only these

  const saveSnooze = (ids) => {
    try { localStorage.setItem(KEY, JSON.stringify({ day: d?.today, ids })); } catch { /* ignore */ }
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
      <button type="button" className="ad-icon-btn ad-bell" aria-label={`Notifications: ${feed.count + waiting.length} waiting`} onClick={() => { setOpen(true); loadFeed(); }}>
        <BellRing size={18} />{feed.count + waiting.length > 0 && <span>{feed.count + waiting.length > 99 ? "99+" : feed.count + waiting.length}</span>}
      </button>
      {open && typeof document !== "undefined" && createPortal(
        <div className="ad-modal-wrap" onClick={(e) => { if (e.target === e.currentTarget) setOpen(false); }} role="dialog" aria-modal="true" aria-labelledby="renew-title">
          <div className="ad-modal">
            <div className="ad-modal-head">
              <BellRing size={20} />
              <div>
                <h2 id="renew-title">Notifications</h2>
                <p>{feed.count + waiting.length ? `${feed.count + waiting.length} waiting for you` : "All caught up"}</p>
              </div>
              <button type="button" className="ad-icon-btn" aria-label="Close" onClick={() => setOpen(false)}><X size={18} /></button>
            </div>
            <div className="ad-bell-bar">
              <span><Smartphone size={15} /> Phone alerts {pushOn ? "on" : "off"} on this device</span>
              <button type="button" className={`ad-btn small${pushOn ? "" : " success"}`} onClick={togglePush}>{pushOn ? "Turn off" : "Turn on"}</button>
            </div>
            {note && <div className="ad-notice tone-info" style={{ margin: "0 18px" }}>{note}</div>}
            <div className="ad-modal-list">
            <h3 className="ad-bell-sec">Updates</h3>
            {feed.items.length === 0 && <p className="ad-muted" style={{ margin: "0 18px 10px", fontSize: 13 }}>No new demo requests, verifications, Help tickets or follow-ups.</p>}
            <ul className="ad-list ad-bell-feed">
              {feed.items.map((it) => {
                const Icon = ICONS[it.kind] || BellRing;
                return (
                  <li key={it.id} className={it.info ? "ad-bell-info" : ""}>
                    <Link href={it.url} onClick={() => setOpen(false)} className="ad-bell-item">
                      <span className={`ad-bell-ic k-${it.kind}`}><Icon size={16} /></span>
                      <span style={{ minWidth: 0, flex: 1 }}><strong>{it.title}</strong><span className="ad-muted" style={{ display: "block", fontSize: 13, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{it.text || "—"}</span></span>
                      <span className="ad-muted" style={{ fontSize: 12, flex: "none" }}>{ago(it.at)}</span>
                    </Link>
                  </li>
                );
              })}
            </ul>
            {clients.length > 0 && <h3 className="ad-bell-sec">Plans ending soon {pending.length ? `· ${pending.length} not reminded` : ""}</h3>}
            <ul className="ad-list">
              {clients.map((c) => (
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
                    {d?.whatsappApi && c.owner_phone && !c.reminded && <button className="ad-btn small" disabled={busy === c.id} onClick={() => sendByApi(c)}><Send size={14} /> Auto-send</button>}
                    {c.days_left < 0 && <button className="ad-btn small danger" disabled={busy === c.id} onClick={() => pauseNow(c)}><Pause size={14} /> Pause</button>}
                    {!c.reminded && !snoozed.includes(c.id) && <button className="ad-btn small" disabled={busy === c.id} onClick={() => laterOne(c)}><Clock3 size={14} /> Remind me later</button>}
                    <Link className="ad-btn small success" href={`/admin/clients?pay=${c.id}`} onClick={() => setOpen(false)}><IndianRupee size={14} /> Paid</Link>
                  </span>
                </li>
              ))}
            </ul>
            </div>
            <div className="ad-modal-foot">
              <span className="ad-muted" style={{ fontSize: 12 }}>{!clients.length ? "Tap an update to open it. It leaves the bell once it's dealt with." : d?.whatsappApi ? "Reminders also go out automatically at 10 am, 3 days before." : "Tip: once WhatsApp Business API is set up, reminders go out automatically 3 days before."}</span>
              {pending.length > 0 && <button className="ad-btn" onClick={later}>Remind me later (all)</button>}
            </div>
          </div>
        </div>,
        document.body, // drawn above the whole page, not inside the top bar (which cut it off)
      )}
    </>
  );
}
