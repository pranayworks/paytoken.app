"use client";
import { useCallback, useEffect, useMemo, useState } from "react";
import { PartyPopper, Plus, Trash2, Pencil, MessageCircle } from "lucide-react";
import { supabaseBrowser } from "@/lib/supabaseBrowser";
import { useTr } from "@/components/owner/OwnerShell";
import { OFFER_KINDS, THEMES, offerLine, offerLive, upcomingFestivals } from "@/lib/offers";
import { indiaToday } from "@/lib/format";


const token = async () => (await supabaseBrowser().auth.getSession()).data.session?.access_token || "";
const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
// "2027-01-01T06:00" (India time, for <input type="datetime-local">) ⇄ ISO
const toLocal = (iso) => (iso ? new Date(new Date(iso).getTime() + 330 * 60000).toISOString().slice(0, 16) : "");
const fromLocal = (v) => (v ? new Date(`${v}:00+05:30`).toISOString() : "");
const when = (iso) => new Date(iso).toLocaleString("en-IN", { timeZone: "Asia/Kolkata", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });
const blank = () => {
  const d = indiaToday();
  return { name: "", kind: "pct", value: 10, min_bill: 0, max_off: 0, buy: 2, get: 1, item_ids: [], starts_at: `${d}T06:00`, ends_at: `${d}T23:00`, daily_from: "", daily_to: "", days: [], theme: "none", note: "", stack: false, active: true };
};

// Settings → Offers & festivals: the owner's own offers (% off, ₹ off, special price, buy X get Y, combo, double
// points) with dates, daily hours and weekdays; festival suggestions; one-tap WhatsApp message.
export default function OffersCard({ shop }) {
  const tr = useTr();
  const [list, setList] = useState(null);
  const [ready, setReady] = useState(true);
  const [menu, setMenu] = useState([]);
  const [form, setForm] = useState(null); // null = closed; { id?, ...fields }
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState(null);
  const [q, setQ] = useState("");
  const boss = ["owner", "manager"].includes(shop.role || "owner");

  const load = useCallback(async () => {
    const r = await fetch(`/api/shops/${shop.id}/offers`, { headers: { Authorization: `Bearer ${await token()}` } }).catch(() => null);
    const j = r?.ok ? await r.json() : { offers: [], ready: true };
    setList(j.offers || []); setReady(j.ready !== false);
  }, [shop.id]);
  useEffect(() => { if (boss) load(); }, [boss, load]);
  useEffect(() => {
    if (!boss) return;
    supabaseBrowser().from("menu_items").select("id, name, price, category").eq("shop_id", shop.id).eq("available", true).order("category").limit(500)
      .then(({ data }) => setMenu(data || []));
  }, [boss, shop.id]);
  const names = useMemo(() => Object.fromEntries(menu.map((m) => [m.id, m.name])), [menu]);
  if (!boss) return null;

  const post = async (body, ok) => {
    setBusy(true); setMsg(null);
    const r = await fetch(`/api/shops/${shop.id}/offers`, { method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${await token()}` }, body: JSON.stringify(body) }).catch(() => null);
    const j = r ? await r.json().catch(() => ({})) : {};
    setBusy(false);
    if (!r?.ok) { setMsg({ ok: false, text: tr(j.error || "Could not save. Please try again.") }); return false; }
    setMsg({ ok: true, text: ok }); load(); return true;
  };
  const save = async () => {
    const offer = { ...form, starts_at: fromLocal(form.starts_at), ends_at: fromLocal(form.ends_at), value: Number(form.value), min_bill: Number(form.min_bill) || 0, max_off: Number(form.max_off) || 0, buy: Number(form.buy), get: Number(form.get) };
    if (await post({ action: "save", id: form.id, offer }, tr("Offer saved. Customers see it on the menu."))) setForm(null);
  };
  const edit = (o) => setForm({ ...o, starts_at: toLocal(o.starts_at), ends_at: toLocal(o.ends_at), daily_from: o.daily_from || "", daily_to: o.daily_to || "" });
  const fromFestival = (f) => setForm({ ...blank(), name: `${f.name} offer`, theme: f.key, starts_at: `${f.day}T06:00`, ends_at: `${f.day}T23:30`, note: `Happy ${f.name}! ${f.emoji}` });
  const waText = (o) => {
    const th = THEMES[o.theme]?.emoji || "🎉";
    return `${th} ${o.name} at ${shop.name}!\n${offerLine(o, names)}${o.note ? `\n${o.note}` : ""}\nTill ${when(o.ends_at)}.\nOrder & pay here: ${typeof window !== "undefined" ? window.location.origin : ""}/s/${shop.id}`;
  };
  const status = (o) => {
    if (!o.active) return ["off", tr("Off")];
    if (new Date(o.ends_at) < new Date()) return ["ended", tr("Ended")];
    if (o.starts_at && new Date(o.starts_at) > new Date()) return ["soon", tr("Starts {when}", { when: when(o.starts_at) })];
    return offerLive(o) ? ["on", tr("On now")] : ["soon", tr("Waiting for its hours")];
  };
  const fest = upcomingFestivals(indiaToday(), 30);
  const k = form ? OFFER_KINDS[form.kind] : null;
  const set = (f) => (e) => setForm({ ...form, [f]: e.target.type === "checkbox" ? e.target.checked : e.target.value });
  const pickItem = (id) => setForm({ ...form, item_ids: form.item_ids.includes(id) ? form.item_ids.filter((x) => x !== id) : [...form.item_ids, id] });

  return (
    <section className="card shop-switches" id="offers">
      <div className="row" style={{ justifyContent: "space-between", alignItems: "center" }}>
        <h3 style={{ margin: 0, display: "flex", gap: 8, alignItems: "center" }}><PartyPopper size={20} /> {tr("Offers & festivals")}</h3>
        {!form && ready && <button type="button" className="btn btn-red" onClick={() => setForm(blank())}><Plus size={16} /> {tr("New offer")}</button>}
      </div>
      <p className="muted" style={{ margin: 0, fontSize: 14 }}>{tr("Run festival offers, happy hours and combos. They switch on and off by themselves, show on the menu with a countdown, and the bill is worked out by Paytoken. You pay for the discount.")}</p>
      {!ready && <p className="err" style={{ margin: 0 }}>{tr("This needs the latest database update. Ask Paytoken to run it.")}</p>}

      {ready && !form && fest.length > 0 && (
        <div className="off-fest">
          <b>{tr("Coming up")}</b>
          <div className="off-fest-row">
            {fest.map((f) => (
              <button key={f.day} type="button" className="off-fest-chip" onClick={() => fromFestival(f)}>
                <span aria-hidden="true">{f.emoji}</span> {tr(f.name)} · {f.inDays === 0 ? tr("today") : f.inDays === 1 ? tr("tomorrow") : tr("in {n} days", { n: f.inDays })} <b>+ {tr("Offer")}</b>
              </button>
            ))}
          </div>
        </div>
      )}

      {form && (
        <div className="off-form">
          <div className="off-grid">
            <label>{tr("Offer name")}<input value={form.name} onChange={set("name")} maxLength={60} placeholder={tr("e.g. New Year offer")} /></label>
            <label>{tr("Festival look")}<select value={form.theme} onChange={set("theme")}>{Object.entries(THEMES).map(([key, th]) => <option key={key} value={key}>{key === "none" ? tr("None") : `${th.emoji} ${tr(th.name)}`}</option>)}</select></label>
            <label>{tr("Type")}<select value={form.kind} onChange={set("kind")}>{Object.entries(OFFER_KINDS).map(([key, x]) => <option key={key} value={key}>{tr(x.label)}</option>)}</select></label>
            {form.kind === "pct" && <label>{tr("% off")}<input type="number" min={1} max={90} value={form.value} onChange={set("value")} /></label>}
            {form.kind === "flat" && <label>{tr("₹ off")}<input type="number" min={1} value={form.value} onChange={set("value")} /></label>}
            {form.kind === "price" && <label>{tr("Special price (₹)")}<input type="number" min={0} value={form.value} onChange={set("value")} /></label>}
            {form.kind === "combo" && <label>{tr("Combo price (₹)")}<input type="number" min={1} value={form.value} onChange={set("value")} /></label>}
            {form.kind === "bxgy" && <>
              <label>{tr("Buy")}<input type="number" min={1} max={20} value={form.buy} onChange={set("buy")} /></label>
              <label>{tr("Get free")}<input type="number" min={1} max={20} value={form.get} onChange={set("get")} /></label>
            </>}
            {["pct", "flat"].includes(form.kind) && <label>{tr("Only on bills of ₹ (0 = any)")}<input type="number" min={0} value={form.min_bill} onChange={set("min_bill")} /></label>}
            {form.kind === "pct" && <label>{tr("Most ₹ off (0 = no limit)")}<input type="number" min={0} value={form.max_off} onChange={set("max_off")} /></label>}
            <label>{tr("Starts")}<input type="datetime-local" value={form.starts_at} onChange={set("starts_at")} /></label>
            <label>{tr("Ends")}<input type="datetime-local" value={form.ends_at} onChange={set("ends_at")} /></label>
            <label>{tr("Daily from (optional)")}<input type="time" value={form.daily_from} onChange={set("daily_from")} /></label>
            <label>{tr("Daily to")}<input type="time" value={form.daily_to} onChange={set("daily_to")} /></label>
          </div>
          <div className="off-days" role="group" aria-label={tr("Days")}>
            <span>{tr("Only on")}:</span>
            {DAYS.map((d, i) => <button key={d} type="button" className="dyn-chip" aria-pressed={form.days.includes(i)} onClick={() => setForm({ ...form, days: form.days.includes(i) ? form.days.filter((x) => x !== i) : [...form.days, i] })}>{tr(d)}</button>)}
            <small className="muted">{form.days.length ? "" : tr("(every day)")}</small>
          </div>
          {form.kind !== "points2" && form.kind !== "flat" && (
            <div className="off-items">
              <b>{form.kind === "pct" || form.kind === "bxgy" ? tr("Items (none picked = all items)") : form.kind === "combo" ? tr("Items in the combo (2 or more)") : tr("Items")}</b>
              <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={tr("Search items")} />
              <div className="off-items-list">
                {menu.filter((m) => !q || m.name.toLowerCase().includes(q.toLowerCase())).slice(0, 60).map((m) => (
                  <label key={m.id} className={form.item_ids.includes(m.id) ? "on" : ""}><input type="checkbox" checked={form.item_ids.includes(m.id)} onChange={() => pickItem(m.id)} /> {m.name} <small>₹{m.price}</small></label>
                ))}
              </div>
            </div>
          )}
          <label>{tr("Message on the menu (optional)")}<input value={form.note} onChange={set("note")} maxLength={140} placeholder={tr("e.g. Happy New Year! 🎆")} /></label>
          <label className="agreement-check"><input type="checkbox" checked={form.stack} onChange={set("stack")} /> {tr("Also give rewards / comeback offer on top (otherwise the bigger one is used)")}</label>
          {k && <p className="pts-preview">{offerLine({ ...form, value: Number(form.value), buy: Number(form.buy), get: Number(form.get), min_bill: Number(form.min_bill) }, names) || "…"}</p>}
          <div className="row" style={{ gap: 8 }}>
            <button type="button" className="btn btn-red" disabled={busy} onClick={save}>{tr("Save offer")}</button>
            <button type="button" className="btn-soft" onClick={() => setForm(null)}>{tr("Cancel")}</button>
          </div>
        </div>
      )}

      {ready && list && list.length > 0 && (
        <ul className="off-list">
          {list.map((o) => {
            const [st, label] = status(o);
            return (
              <li key={o.id} className={`st-${st}`}>
                <div>
                  <b>{THEMES[o.theme]?.emoji || "🎉"} {o.name}</b> <span className={`off-chip ${st}`}>{label}</span>
                  <p>{offerLine(o, names)}</p>
                  <small className="muted">{o.starts_at ? `${when(o.starts_at)} → ` : `${tr("Now")} → `}{when(o.ends_at)}{o.daily_from ? ` · ${o.daily_from}–${o.daily_to}` : ""}{o.days?.length ? ` · ${o.days.map((d) => tr(DAYS[d])).join(", ")}` : ""}</small>
                </div>
                <div className="off-actions">
                  <button type="button" role="switch" aria-checked={o.active} aria-label={tr("On / off")} className={`sw${o.active ? " on" : ""}`} disabled={busy} onClick={() => post({ action: "toggle", id: o.id, active: !o.active }, o.active ? tr("Offer off") : tr("Offer on"))}><span /></button>
                  <a className="btn-soft" href={`https://wa.me/?text=${encodeURIComponent(waText(o))}`} target="_blank" rel="noreferrer" aria-label={tr("Send on WhatsApp")}><MessageCircle size={16} /></a>
                  <button type="button" className="btn-soft" onClick={() => edit(o)} aria-label={tr("Edit")}><Pencil size={16} /></button>
                  <button type="button" className="btn-soft" disabled={busy} onClick={() => window.confirm(tr("Delete this offer?")) && post({ action: "delete", id: o.id }, tr("Offer deleted"))} aria-label={tr("Delete")}><Trash2 size={16} /></button>
                </div>
              </li>
            );
          })}
        </ul>
      )}
      {ready && list && list.length === 0 && !form && <p className="muted" style={{ margin: 0 }}>{tr("No offers yet. Tap New offer, or pick a festival above.")}</p>}
      {msg && <p role="status" className={msg.ok ? "okmsg" : "err"} style={{ margin: 0 }}>{msg.text}</p>}
    </section>
  );
}
