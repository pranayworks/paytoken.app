"use client";
import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { LifeBuoy, X, CheckCircle2 } from "lucide-react";
import { supabaseBrowser } from "@/lib/supabaseBrowser";
import { TOPICS, CUSTOMER_TOPICS, TEAM_TOPICS } from "@/lib/help";
import { whatsappSalesLink } from "@/lib/site";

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
    setState({ busy: false, done: true, err: "" });
    setF({ ...f, message: "", topic: "" });
  };
  const wa = whatsappSalesLink(`Hi Paytoken, I need help${shopId ? ` (shop ${shopId.slice(0, 8)})` : ""}.`);

  const trigger = variant === "float"
    ? <button type="button" className={`help-float ${className}`} onClick={() => { setOpen(true); setState({ busy: false, done: false, err: "" }); }} aria-label={t("help")}><LifeBuoy size={18} /> {label || t("help")}</button>
    : variant === "link"
      ? <button type="button" className={`help-link ${className}`} onClick={() => { setOpen(true); setState({ busy: false, done: false, err: "" }); }}>{label || t("help")}</button>
      : <button type="button" className={`help-inline ${className}`} onClick={() => { setOpen(true); setState({ busy: false, done: false, err: "" }); }}><LifeBuoy size={16} /> {label || t("help")}</button>;

  return (
    <>
      {trigger}
      {open && typeof document !== "undefined" && createPortal(
        <div className="help-back" onClick={(e) => e.target === e.currentTarget && setOpen(false)}>
          <div className="help-sheet" role="dialog" aria-modal="true" aria-labelledby="help-h">
            <div className="help-head">
              <h2 id="help-h">{state.done ? "✅" : "🛟"} {state.done ? t("help") : t("title")}</h2>
              <button type="button" className="help-x" onClick={() => setOpen(false)} aria-label={t("close")}><X size={22} /></button>
            </div>
            {state.done ? (
              <div className="help-done" role="status">
                <CheckCircle2 size={44} />
                <p><b>{t("sent")}</b></p>
                {who === "customer" && <p className="muted">{t("sentShop")}</p>}
                <button type="button" className="btn btn-red" onClick={() => setOpen(false)}>{t("close")}</button>
              </div>
            ) : (
              <form onSubmit={send} className="help-form">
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
