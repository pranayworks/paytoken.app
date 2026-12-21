"use client";
import { useEffect, useState } from "react";
import { Volume2, Square, Share2 } from "lucide-react";
import { useTr, useOwnerText } from "@/components/owner/OwnerShell";
import { summaryText } from "@/lib/voiceSummary";

const LANG = { en: "en-IN", te: "te-IN", hi: "hi-IN" };
export default function VoiceSummary({ shop, report }) {
  const tr = useTr();
  const { lang } = useOwnerText();
  const [speaking, setSpeaking] = useState(false);
  const [note, setNote] = useState("");
  const [canSpeak, setCanSpeak] = useState(false);
  useEffect(() => { setCanSpeak(typeof window !== "undefined" && "speechSynthesis" in window); }, []);
  useEffect(() => () => { try { window.speechSynthesis?.cancel(); } catch {} }, []);
  if (!report) return null;

  const items = report.items || [];
  const hours = report.hours || [];
  const busy = hours.length ? hours.reduce((a, b) => (b.orders > a.orders ? b : a)) : null;
  const data = {
    shopName: shop.name, revenue: Math.round(report.today?.revenue || 0), orders: report.today?.orders || 0,
    top: items[0]?.name || "", topQty: items[0]?.qty || 0, busyHour: busy ? busy.hour : null, yesterday: Math.round(report.yesterday?.revenue || 0),
  };
  const l = lang === "te" || lang === "hi" ? lang : "en";
  const text = summaryText(l, data);

  const speak = () => {
    const synth = window.speechSynthesis;
    if (speaking) { synth.cancel(); setSpeaking(false); return; }
    const voices = synth.getVoices();
    // Use a voice for the owner's language if this phone has one; otherwise read the English version.
    let useLang = LANG[l], words = text;
    const voice = voices.find((v) => v.lang?.toLowerCase().startsWith(LANG[l].slice(0, 2)));
    if (!voice && l !== "en" && voices.length) {
      useLang = "en-IN"; words = summaryText("en", data);
      setNote(tr("This phone has no {lang} voice, so it reads in English. You can add the voice in the phone's text-to-speech settings.", { lang: l === "te" ? "Telugu" : "Hindi" }));
    } else setNote("");
    const u = new SpeechSynthesisUtterance(words);
    u.lang = useLang;
    if (voice && useLang === LANG[l]) u.voice = voice;
    u.rate = 0.95;
    u.onend = () => setSpeaking(false);
    u.onerror = () => setSpeaking(false);
    synth.cancel();
    synth.speak(u);
    setSpeaking(true);
  };

  return (
    <section className="card voice-sum" aria-labelledby="voice-sum-h">
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
        <h3 id="voice-sum-h" style={{ margin: 0 }}>{tr("Today's summary")}</h3>
        <div className="row" style={{ gap: 8 }}>
          {canSpeak && <button type="button" className="btn btn-red" onClick={speak}>{speaking ? <Square size={16} /> : <Volume2 size={18} />} {speaking ? tr("Stop") : tr("Listen")}</button>}
          <a className="btn" href={`https://wa.me/?text=${encodeURIComponent(text)}`} target="_blank" rel="noreferrer" style={{ background: "#25d366", color: "#08321a" }}><Share2 size={16} /> WhatsApp</a>
        </div>
      </div>
      <p style={{ margin: 0, fontSize: 16, lineHeight: 1.5 }}>{text}</p>
      {note && <p className="muted" style={{ margin: 0, fontSize: 13 }}>{note}</p>}
    </section>
  );
}
