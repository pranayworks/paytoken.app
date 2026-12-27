"use client";
import { useEffect, useMemo, useState } from "react";
import { useTr } from "@/components/owner/OwnerShell";
import { supabaseBrowser } from "@/lib/supabaseBrowser";
import { MAX_SPECIALS, specialLink, specialText, indiaDate } from "@/lib/waOrder";

// Owner home: "Today's special". Pick up to 3 items and a short note; Paytoken writes the WhatsApp message with
// a menu link that shows those items first. The owner sends it to his WhatsApp Business broadcast list
// (customers who saved his number), so nothing is sent by Paytoken itself.
export default function TodaysSpecial({ shop }) {
  const tr = useTr();
  const key = `pt_special_${shop.id}`;
  const [items, setItems] = useState(null);
  const [picked, setPicked] = useState([]);
  const [note, setNote] = useState("");
  const [lang, setLang] = useState("en");
  const [q, setQ] = useState("");
  const [copied, setCopied] = useState(false);
  const [site, setSite] = useState("");

  useEffect(() => {
    setSite(window.location.origin);
    try { const s = JSON.parse(localStorage.getItem(key) || "{}"); if (Array.isArray(s.picked)) setPicked(s.picked.slice(0, MAX_SPECIALS)); if (typeof s.note === "string") setNote(s.note); if (["en", "te", "hi"].includes(s.lang)) setLang(s.lang); } catch {}
    supabaseBrowser().from("menu_items").select("id, name, price, available, counter_only, category").eq("shop_id", shop.id).order("category").order("name")
      .then(({ data }) => setItems((data || []).filter((i) => Number(i.price) > 0 && !i.counter_only)));
  }, [shop.id]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { try { localStorage.setItem(key, JSON.stringify({ picked, note, lang })); } catch {} }, [picked, note, lang, key]);

  const chosen = useMemo(() => picked.map((id) => (items || []).find((i) => i.id === id)).filter(Boolean), [picked, items]);
  const shown = useMemo(() => {
    // Picked items always stay on top (so searching for another doesn't hide them), then the search results.
    const s = q.trim().toLowerCase();
    const all = items || [];
    const top = picked.map((id) => all.find((i) => i.id === id)).filter(Boolean);
    return [...top, ...all.filter((i) => !picked.includes(i.id) && (!s || i.name.toLowerCase().includes(s))).slice(0, 40)];
  }, [items, q, picked]);
  const link = site ? specialLink(site, shop, chosen.map((i) => i.id)) : "";
  const text = chosen.length && link ? specialText({ shopName: shop.name, items: chosen, note, link, lang }) : "";

  const toggle = (id) => setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : p.length >= MAX_SPECIALS ? p : [...p, id]));
  // Sending or copying also saves it as today's special, so Paytoken's WhatsApp menu can offer "⭐ Today's special".
  // (Needs database update 049; without it nothing breaks, the WhatsApp menu just doesn't show the option.)
  const remember = () => {
    if (!chosen.length || !("wa_special" in shop)) return;
    supabaseBrowser().from("shops").update({ wa_special: { ids: chosen.map((i) => i.id), note: note.trim().slice(0, 120), at: indiaDate() } }).eq("id", shop.id).then(() => {});
  };
  const copy = async () => { remember(); try { await navigator.clipboard.writeText(text); setCopied(true); setTimeout(() => setCopied(false), 2500); } catch {} };

  if (items && items.length === 0) return null;
  return (
    <div className="card" style={{ display: "grid", gap: 10 }}>
      <strong>📣 {tr("Today's special")}</strong>
      <span className="muted" style={{ fontSize: 14 }}>{tr("Pick up to 3 items. Paytoken writes the WhatsApp message with your menu link; send it to your WhatsApp broadcast list.")}</span>
      {items === null ? <span className="muted">{tr("Loading…")}</span> : (
        <>
          <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder={tr("Search items")} aria-label={tr("Search items")} />
          <div style={{ display: "flex", flexWrap: "wrap", gap: 6, maxHeight: 180, overflowY: "auto" }}>
            {shown.map((i) => {
              const on = picked.includes(i.id);
              return (
                <button key={i.id} type="button" aria-pressed={on} onClick={() => toggle(i.id)} disabled={!on && picked.length >= MAX_SPECIALS}
                  className={on ? "btn-tur" : "btn-soft"} style={{ minHeight: 34, padding: "0 12px", fontSize: 14 }}>
                  {on ? "✓ " : ""}{i.name} · ₹{Number(i.price)}{i.available === false ? ` (${tr("sold out")})` : ""}
                </button>
              );
            })}
          </div>
          <input value={note} onChange={(e) => setNote(e.target.value.slice(0, 120))} placeholder={tr("Optional note, e.g. Hot samosas from 4 pm")} aria-label={tr("Optional note")} />
          <label className="row" style={{ gap: 8, fontSize: 14 }}>{tr("Message language")}
            <select value={lang} onChange={(e) => setLang(e.target.value)}>
              <option value="en">English</option><option value="te">తెలుగు</option><option value="hi">हिन्दी</option>
            </select>
          </label>
          {text ? (
            <>
              <pre style={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere", fontFamily: "inherit", background: "#f6f6f6", padding: 10, borderRadius: 8, margin: 0, fontSize: 14 }}>{text}</pre>
              <div className="row" style={{ gap: 8 }}>
                <a className="btn" href={`https://wa.me/?text=${encodeURIComponent(text)}`} target="_blank" rel="noreferrer" onClick={remember} style={{ background: "#25d366", color: "#08321a", fontWeight: 700 }}>{tr("Send on WhatsApp")}</a>
                <button type="button" className="btn btn-soft" onClick={copy}>{copied ? tr("Copied ✓") : tr("Copy message")}</button>
              </div>
              <span className="muted" style={{ fontSize: 13 }}>{tr("In WhatsApp, choose your broadcast list. Only customers who saved your number get broadcasts, so it's not spam.")}</span>
            </>
          ) : <span className="muted" style={{ fontSize: 14 }}>{tr("Pick at least one item to see the message.")}</span>}
        </>
      )}
    </div>
  );
}
