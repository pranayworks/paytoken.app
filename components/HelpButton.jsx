"use client";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { LifeBuoy, X, CheckCircle2 } from "lucide-react";
import { supabaseBrowser } from "@/lib/supabaseBrowser";
import { TOPICS, CUSTOMER_TOPICS, TEAM_TOPICS } from "@/lib/help";
import { whatsappSalesLink } from "@/lib/site";
import { findAnswers, botFor } from "@/lib/helpBot";

const L = {
  help: ["Help", "సహాయం", "मदद"],
  title: ["Tell us the problem", "సమస్య చెప్పండి", "समस्या बताइए"],
  sub: ["It reaches the Paytoken team straight away. We reply on WhatsApp or a call.", "ఇది వెంటనే Paytoken టీమ్‌కు చేరుతుంది. WhatsApp లేదా కాల్‌లో జవాబిస్తాం.", "यह तुरंत Paytoken टीम तक पहुँचता है। हम WhatsApp या कॉल पर जवाब देंगे।"],
  what: ["What is it about?", "ఏ విషయం గురించి?", "किस बारे में?"],
  msg: ["What happened?", "ఏమైంది?", "क्या हुआ?"],
  msgPh: ["e.g. I paid ₹30 but didn't get a token", "ఉదా: ₹30 చెల్లించాను కానీ టోకెన్ రాలేదు", "जैसे: ₹30 दिए पर टोकन नहीं मिला"],
  name: ["Your name", "మీ పేరు", "आपका नाम"],
  phone: ["Mobile number (to reply)", "మొబైల్ నంబర్ (జవాబు కోసం)", "मोबाइल नंबर (जवाब के लिए)"],
  send: ["Send", "పంపండి", "भेजें"],
  sending: ["Sending…", "పంపుతోంది…", "भेज रहे हैं…"],
  sent: ["Sent! We'll get back to you soon.", "పంపాం! త్వరలో మిమ్మల్ని సంప్రదిస్తాం.", "भेज दिया! हम जल्द संपर्क करेंगे।"],
  sentShop: ["For an order, also show your token at the counter.", "ఆర్డర్ విషయమైతే కౌంటర్‌లో మీ టోకెన్ కూడా చూపించండి.", "ऑर्डर के लिए काउंटर पर अपना टोकन भी दिखाइए।"],
  botHi: ["Hi! I'm the Paytoken helper. Tap a question or type your problem.", "నమస్తే! నేను Paytoken సహాయకుడిని. ప్రశ్న నొక్కండి లేదా మీ సమస్య టైప్ చేయండి.", "नमस्ते! मैं Paytoken सहायक हूँ। सवाल दबाएँ या अपनी समस्या लिखें।"],
  ask: ["Type your problem…", "మీ సమస్య టైప్ చేయండి…", "अपनी समस्या लिखें…"],
  solved: ["✅ That solved it", "✅ పరిష్కారమైంది", "✅ हल हो गया"],
  notSolved: ["📝 Not solved: raise a ticket", "📝 కాలేదు: టికెట్ పెట్టండి", "📝 नहीं हुआ: टिकट बनाएँ"],
  noAnswer: ["I couldn't find a ready answer for that. Raise a ticket and the Paytoken team will help you.", "దానికి సిద్ధంగా సమాధానం లేదు. టికెట్ పెట్టండి, Paytoken టీమ్ సహాయం చేస్తుంది.", "इसका तैयार जवाब नहीं मिला। टिकट बनाएँ, Paytoken टीम मदद करेगी।"],
  glad: ["Great! Glad it's sorted. 🙏", "బాగుంది! పరిష్కారమైనందుకు సంతోషం. 🙏", "बढ़िया! खुशी है कि हल हो गया। 🙏"],
  also: ["Maybe you meant:", "బహుశా మీ ఉద్దేశం:", "शायद आपका मतलब:"],
  ticket: ["📝 Raise a ticket", "📝 టికెట్ పెట్టండి", "📝 टिकट बनाएँ"],
  backChat: ["← Back to chat", "← చాట్‌కి వెనక్కి", "← चैट पर वापस"],
  ticketNo: ["Ticket", "టికెట్", "टिकट"],
  orWa: ["Urgent? WhatsApp us", "అత్యవసరమా? WhatsApp చేయండి", "ज़रूरी है? WhatsApp करें"],
  close: ["Close", "మూసివేయండి", "बंद करें"],
  short: ["Please write a few words.", "దయచేసి కొన్ని మాటలు రాయండి.", "कृपया कुछ शब्द लिखें।"],
  noNet: ["No internet. Please try again.", "ఇంటర్నెట్ లేదు. మళ్ళీ ప్రయత్నించండి.", "इंटरनेट नहीं है। फिर कोशिश करें।"],
};
const IDX = { en: 0, te: 1, hi: 2 };

// "Help" anywhere: customers, shop owners and staff send a problem; it's saved and emailed to the Paytoken team.
// who: "customer" | "owner" (owner or staff, worked out from their login) | "visitor". variant: "float" | "inline" | "link".
export default function HelpButton({ who = "visitor", shopId = "", orderId = "", lang = "en", variant = "inline", label, className = "" }) {
  const i = IDX[lang] ?? 0;
  const t = (k) => L[k][i];
  const [open, setOpen] = useState(false);
  const [f, setF] = useState({ topic: "", message: "", name: "", phone: "", website: "" });
  const [state, setState] = useState({ busy: false, done: false, err: "" });
  const topics = who === "customer" ? CUSTOMER_TOPICS : TEAM_TOPICS;
  // Chat first (customers, owners, staff); website visitors go straight to the form.
  const bot = who === "customer" || who === "owner";
  const [mode, setMode] = useState(bot ? "chat" : "ticket");
  const [chat, setChat] = useState([]); // [{ from: "bot" | "me", text, entry?, more?, none? }]
  const [ask, setAsk] = useState("");
  const [ticketId, setTicketId] = useState("");
  const L3 = (arr) => arr[i] || arr[0];
  const reply = (entry, more = []) => setChat((c) => [...c, { from: "bot", text: L3(entry.a), entry, more }]);
  const pick = (entry) => { setChat((c) => [...c, { from: "me", text: L3(entry.q) }]); reply(entry); };
  const sendAsk = (e) => {
    e?.preventDefault();
    const q = ask.trim();
    if (q.length < 2) return;
    setAsk("");
    const found = findAnswers(q, who);
    setChat((c) => [...c, { from: "me", text: q }]);
    if (found.length) reply(found[0], found.slice(1));
    else setChat((c) => [...c, { from: "bot", text: t("noAnswer"), none: true, asked: q }]);
  };
  const toTicket = (topic = "", text = "") => {
    setF((v) => ({ ...v, topic: topic || v.topic, message: text || v.message }));
    setMode("ticket"); setState({ busy: false, done: false, err: "" });
  };
  const msgsRef = useRef(null);
  useEffect(() => { const el = msgsRef.current; if (el) el.scrollTop = el.scrollHeight; }, [chat.length, mode, open]);
  const lastAsked = () => [...chat].reverse().find((m) => m.from === "me")?.text || "";
  useEffect(() => {
    if (!open) return;
    const k = (e) => e.key === "Escape" && setOpen(false);
    window.addEventListener("keydown", k);
    try { const p = localStorage.getItem("pt_help_phone"); if (p && !f.phone) setF((v) => ({ ...v, phone: p })); } catch {}
    return () => window.removeEventListener("keydown", k);
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps

  const send = async (e) => {
    e.preventDefault();
    if (f.message.trim().length < 5) return setState({ busy: false, done: false, err: t("short") });
    setState({ busy: true, done: false, err: "" });
    let auth = {};
    try { const { data } = await supabaseBrowser().auth.getSession(); if (data.session) auth = { Authorization: `Bearer ${data.session.access_token}` }; } catch {}
    const r = await fetch("/api/help", { method: "POST", headers: { "Content-Type": "application/json", ...auth },
      body: JSON.stringify({ ...f, topic: f.topic || "other", who, shopId, orderId, page: window.location.pathname }) }).catch(() => null);
    const j = await r?.json().catch(() => ({}));
    if (!r) return setState({ busy: false, done: false, err: t("noNet") });
    if (!r.ok) return setState({ busy: false, done: false, err: j?.error || t("noNet") });
    try { if (f.phone) localStorage.setItem("pt_help_phone", f.phone); } catch {}
    setTicketId(j?.id ? String(j.id).slice(0, 8).toUpperCase() : "");
    setState({ busy: false, done: true, err: "" });
    setF({ ...f, message: "", topic: "" });
  };
  const wa = whatsappSalesLink(`Hi Paytoken, I need help${shopId ? ` (shop ${shopId.slice(0, 8)})` : ""}.`);

  const trigger = variant === "float"
    ? <button type="button" className={`help-float ${className}`} onClick={() => { setOpen(true); setMode(bot ? "chat" : "ticket"); setState({ busy: false, done: false, err: "" }); }} aria-label={t("help")}><LifeBuoy size={18} /> {label || t("help")}</button>
    : variant === "link"
      ? <button type="button" className={`help-link ${className}`} onClick={() => { setOpen(true); setMode(bot ? "chat" : "ticket"); setState({ busy: false, done: false, err: "" }); }}>{label || t("help")}</button>
      : <button type="button" className={`help-inline ${className}`} onClick={() => { setOpen(true); setMode(bot ? "chat" : "ticket"); setState({ busy: false, done: false, err: "" }); }}><LifeBuoy size={16} /> {label || t("help")}</button>;

  return (
    <>
      {trigger}
      {open && typeof document !== "undefined" && createPortal(
        <div className="help-back" onClick={(e) => e.target === e.currentTarget && setOpen(false)}>
          <div className="help-sheet" role="dialog" aria-modal="true" aria-labelledby="help-h">
            <div className="help-head">
              <h2 id="help-h">{state.done ? "✅" : mode === "chat" ? "💬" : "🛟"} {state.done ? t("help") : mode === "chat" ? t("help") : t("title")}</h2>
              <button type="button" className="help-x" onClick={() => setOpen(false)} aria-label={t("close")}><X size={22} /></button>
            </div>
            {state.done ? (
              <div className="help-done" role="status">
                <CheckCircle2 size={44} />
                <p><b>{t("sent")}</b></p>
                {ticketId && <p className="help-ticket-no">{t("ticketNo")} #{ticketId}</p>}
                {who === "customer" && <p className="muted">{t("sentShop")}</p>}
                <button type="button" className="btn btn-red" onClick={() => setOpen(false)}>{t("close")}</button>
              </div>
            ) : mode === "chat" ? (
              <div className="help-chat">
                <div className="help-msgs" aria-live="polite" ref={msgsRef}>
                  <div className="help-msg bot">{t("botHi")}</div>
                  {chat.length === 0 && (
                    <div className="help-chips">{botFor(who).map((e) => <button key={e.id} type="button" onClick={() => pick(e)}>{L3(e.q)}</button>)}</div>
                  )}
                  {chat.map((m, k) => (
                    <div key={k} className={`help-msg ${m.from}`}>
                      <div>{m.text}</div>
                      {m.from === "bot" && k === chat.length - 1 && !m.glad && (
                        <div className="help-msg-acts">
                          {m.entry && <button type="button" onClick={() => setChat((c) => [...c, { from: "bot", text: t("glad"), glad: true }])}>{t("solved")}</button>}
                          <button type="button" onClick={() => toTicket(m.entry?.topic || (m.none ? "" : "other"), m.asked || lastAsked())}>{t("notSolved")}</button>
                        </div>
                      )}
                      {m.more?.length > 0 && k === chat.length - 1 && (
                        <div className="help-chips"><small>{t("also")}</small>{m.more.map((e) => <button key={e.id} type="button" onClick={() => pick(e)}>{L3(e.q)}</button>)}</div>
                      )}
                    </div>
                  ))}
                  {chat.length > 0 && chat[chat.length - 1].glad && (
                    <div className="help-chips">{botFor(who).slice(0, 4).map((e) => <button key={e.id} type="button" onClick={() => pick(e)}>{L3(e.q)}</button>)}</div>
                  )}
                </div>
                <form className="help-ask" onSubmit={sendAsk}>
                  <input value={ask} onChange={(e) => setAsk(e.target.value)} placeholder={t("ask")} aria-label={t("ask")} maxLength={300} />
                  <button type="submit" className="btn btn-red" disabled={ask.trim().length < 2} aria-label="Send">➤</button>
                </form>
                <button type="button" className="help-to-ticket" onClick={() => toTicket("", lastAsked())}>{t("ticket")}</button>
              </div>
            ) : (
              <form onSubmit={send} className="help-form">
                {bot && <button type="button" className="help-to-ticket" style={{ justifySelf: "start" }} onClick={() => setMode("chat")}>{t("backChat")}</button>}
                <p className="muted" style={{ margin: 0 }}>{t("sub")}</p>
                <div className="help-topics" role="group" aria-label={t("what")}>
                  {topics.map((k) => <button key={k} type="button" aria-pressed={f.topic === k} onClick={() => setF({ ...f, topic: k })}>{TOPICS[k][i]}</button>)}
                </div>
                <label>{t("msg")}<textarea required rows={4} maxLength={2000} value={f.message} onChange={(e) => setF({ ...f, message: e.target.value })} placeholder={t("msgPh")} /></label>
                {who !== "owner" && <label>{t("name")}<input maxLength={80} value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} autoComplete="name" /></label>}
                <label>{t("phone")}<input type="tel" inputMode="numeric" maxLength={10} value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value.replace(/\D/g, "").slice(0, 10) })} placeholder="9876543210" autoComplete="tel-national" /></label>
                <input className="hp" tabIndex={-1} autoComplete="off" value={f.website} onChange={(e) => setF({ ...f, website: e.target.value })} aria-hidden="true" />
                {state.err && <p className="err" role="alert" style={{ margin: 0 }}>{state.err}</p>}
                <button className="btn btn-red" disabled={state.busy}>{state.busy ? t("sending") : t("send")}</button>
                {wa && <a href={wa} target="_blank" rel="noreferrer" className="help-wa">{t("orWa")}</a>}
              </form>
            )}
          </div>
        </div>,
        document.body,
      )}
    </>
  );
}
