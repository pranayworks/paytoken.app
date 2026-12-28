"use client";
import { use, useCallback, useEffect, useState } from "react";
import ShopFrame from "@/components/owner/ShopFrame";
import Locked from "@/components/owner/Locked";
import { useOwnerText } from "@/components/owner/OwnerShell";
import { hasFeature } from "@/lib/features";
import { supabaseBrowser } from "@/lib/supabaseBrowser";
import { indiaTime } from "@/lib/format";

const todayIndia = () => new Date(Date.now() + 5.5 * 3600000).toISOString().slice(0, 10);
const toIso = (date, time) => new Date(`${date}T${time}:00+05:30`).toISOString();
const partsOf = (iso) => { const d = new Date(new Date(iso).getTime() + 5.5 * 3600000).toISOString(); return { date: d.slice(0, 10), time: d.slice(11, 16) }; };
const when = (iso) => new Date(iso).toLocaleString("en-IN", { timeZone: "Asia/Kolkata", weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });
const BLANK = { name: "", phone: "", guests: "2", date: "", time: "19:30", table: "", note: "" };
const STATUS = { requested: "New request", booked: "Booked", seated: "Seated", cancelled: "Cancelled", no_show: "No-show" };

// Table bookings: add, edit, seat (opens the table), cancel or mark no-show. Updates live on every screen.
function Reservations({ shop }) {
  const { w } = useOwnerText();
  const [day, setDay] = useState(todayIndia());
  const [list, setList] = useState(null);
  const [form, setForm] = useState(null); // null = closed; { id?, ...fields }
  const [msg, setMsg] = useState(null);
  const [busy, setBusy] = useState(false);
  const [requests, setRequests] = useState([]);
  const [bookOn, setBookOn] = useState(shop.bookings_on !== false);
  const tables = Number(shop.table_count || 0);

  const load = useCallback(async () => {
    const from = toIso(day, "00:00"), to = new Date(new Date(from).getTime() + 86400000).toISOString();
    const { data, error } = await supabaseBrowser().from("table_reservations").select("*").eq("shop_id", shop.id).gte("reserve_at", from).lt("reserve_at", to).order("reserve_at");
    if (error) return setList("missing");
    setList(data || []);
    // Customers' table requests from the menu, waiting for an answer (any day from now on).
    const { data: req } = await supabaseBrowser().from("table_reservations").select("*").eq("shop_id", shop.id).eq("status", "requested").gte("reserve_at", new Date(Date.now() - 3600000).toISOString()).order("reserve_at").limit(50);
    setRequests(req || []);
  }, [shop.id, day]);
  useEffect(() => {
    load();
    const sb = supabaseBrowser();
    const ch = sb.channel(`bookings-${shop.id}`).on("postgres_changes", { event: "*", schema: "public", table: "table_reservations", filter: `shop_id=eq.${shop.id}` }, load).subscribe();
    return () => { sb.removeChannel(ch); };
  }, [shop.id, load]);

  if (!hasFeature(shop, "tables")) return <Locked shop={shop} feature="tables" />;
  if (list === "missing") return <div className="card">Reservations need the latest database update (022). Ask Paytoken to run it.</div>;

  const save = async (e) => {
    e.preventDefault();
    const phone = form.phone.replace(/\D/g, "");
    if (phone && phone.length !== 10) return setMsg({ ok: false, text: "Phone number must be 10 digits, or leave it blank." });
    const row = { shop_id: shop.id, name: form.name.trim(), phone, guests: Math.min(50, Math.max(1, Number(form.guests) || 1)), reserve_at: toIso(form.date, form.time), table_no: form.table ? Number(form.table) : null, note: form.note.trim() };
    setBusy(true);
    const sb = supabaseBrowser();
    const { error } = form.id ? await sb.from("table_reservations").update(row).eq("id", form.id) : await sb.from("table_reservations").insert(row);
    setBusy(false);
    if (error) return setMsg({ ok: false, text: "Could not save the reservation. Please check the details." });
    setMsg({ ok: true, text: `${form.id ? "Updated" : "Booked"}: ${row.name}, ${row.guests} guests at ${form.time}${row.table_no ? `, Table ${row.table_no}` : ""}.` });
    setDay(form.date);
    setForm(null);
    load();
  };
  const waText = (r, ok) => ok
    ? `Hi ${r.name}, your table for ${r.guests} at ${shop.name} is confirmed for ${when(r.reserve_at)}. See you soon!`
    : `Hi ${r.name}, sorry, we can't take a table booking for ${when(r.reserve_at)} at ${shop.name}. Please call us or pick another time.`;
  const answer = async (r, ok) => {
    if (!ok && !window.confirm(`Decline ${r.name}'s request?`)) return;
    const { error } = await supabaseBrowser().from("table_reservations").update({ status: ok ? "booked" : "cancelled" }).eq("id", r.id).eq("status", "requested");
    if (error) return setMsg({ ok: false, text: "Could not save. Please try again." });
    setMsg({ ok: true, text: ok ? `Confirmed: ${r.name}, ${r.guests} guests, ${when(r.reserve_at)}. Tell them on WhatsApp:` : `Declined ${r.name}'s request. Tell them on WhatsApp:`, wa: r.phone ? `https://wa.me/91${r.phone}?text=${encodeURIComponent(waText(r, ok))}` : "" });
    load();
  };
  const toggleBook = async (v) => {
    setBookOn(v);
    const { error } = await supabaseBrowser().from("shops").update({ bookings_on: v }).eq("id", shop.id);
    if (error) { setBookOn(!v); setMsg({ ok: false, text: shop.is_demo ? "🔒 Locked in the demo. In your own shop you can turn this on or off." : /bookings_on/.test(error.message || "") ? "This needs database update 053. Ask Paytoken to run it." : "Could not save. Please try again." }); }
  };
  const setStatus = async (r, status) => {
    await supabaseBrowser().from("table_reservations").update({ status }).eq("id", r.id);
    load();
  };
  const seat = async (r) => {
    let table = r.table_no;
    if (!table) {
      const pick = window.prompt(`Which table for ${r.name}? (1–${tables})`);
      table = Number(pick);
      if (!Number.isInteger(table) || table < 1 || table > tables) return;
    }
    const { data, error } = await supabaseBrowser().rpc("table_open", { p_shop: shop.id, p_table: table, p_name: r.name, p_guests: r.guests, p_reservation: r.id });
    if (error || data?.ok === false) return setMsg({ ok: false, text: data?.message || "Could not seat. Is the table free?" });
    setMsg({ ok: true, text: `${r.name} seated at Table ${table}.` });
    load();
  };

  return (
    <div style={{ display: "grid", gap: 16 }}>
      <div className="res-bar">
        <input type="date" value={day} onChange={(e) => setDay(e.target.value)} aria-label={w.date} />
        <button type="button" className="ad-btn" onClick={() => setDay(todayIndia())}>Today</button>
        <button type="button" className="ad-btn primary" onClick={() => { setForm({ ...BLANK, date: day }); setMsg(null); }}>+ {w.addBooking}</button>
      </div>
      <label className="card row res-online" style={{ gap: 10, fontWeight: 600 }}>
        <input type="checkbox" checked={bookOn} onChange={(e) => toggleBook(e.target.checked)} style={{ width: 22, minHeight: 22 }} />
        <span>📅 Customers can ask for a table from the menu<span className="ad-muted" style={{ display: "block", fontWeight: 400, fontSize: 13 }}>They pick the day, time and guests. You confirm or decline here, then tell them on WhatsApp.</span></span>
      </label>
      {msg && <p className={msg.ok ? "okmsg" : "err"} role="status">{msg.text}{msg.wa && <> <a className="ad-btn small success" href={msg.wa} target="_blank" rel="noreferrer">WhatsApp</a></>}</p>}
      {requests.length > 0 && (
        <div className="card res-requests">
          <h3 style={{ margin: 0 }}>🔔 New table requests ({requests.length})</h3>
          {requests.map((r) => (
            <div key={r.id} className="res-req">
              <div>
                <strong>{r.name}</strong> · {r.guests} guests · {when(r.reserve_at)}
                <div className="ad-muted" style={{ fontSize: 13 }}>{r.phone && <a href={`tel:${r.phone}`}>{r.phone}</a>}{r.note ? ` · ${r.note}` : ""}</div>
              </div>
              <div className="res-actions">
                <button type="button" className="ad-btn small success" onClick={() => answer(r, true)}>✅ Confirm</button>
                <button type="button" className="ad-btn small danger" onClick={() => answer(r, false)}>❌ Can't</button>
              </div>
            </div>
          ))}
        </div>
      )}
      {form && (
        <form className="card res-form" onSubmit={save}>
          <h3 style={{ margin: 0 }}>{form.id ? w.edit : w.addBooking}</h3>
          <label>{w.name}<input required maxLength={60} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></label>
          <label>{w.phone}<input inputMode="numeric" maxLength={10} value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value.replace(/\D/g, "") })} placeholder="9876543210" /></label>
          <label>{w.guests}<input type="number" min={1} max={50} value={form.guests} onChange={(e) => setForm({ ...form, guests: e.target.value })} /></label>
          <label>{w.date}<input type="date" required value={form.date} onChange={(e) => setForm({ ...form, date: e.target.value })} /></label>
          <label>{w.time}<input type="time" required step={900} value={form.time} onChange={(e) => setForm({ ...form, time: e.target.value })} /></label>
          <label>Table<select value={form.table} onChange={(e) => setForm({ ...form, table: e.target.value })}>
            <option value="">{w.anyTable}</option>
            {Array.from({ length: tables }, (_, i) => <option key={i + 1} value={i + 1}>Table {i + 1}</option>)}
          </select></label>
          <label className="wide">{w.note}<input maxLength={200} value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} placeholder="Birthday, window seat, high chair…" /></label>
          <div className="res-actions"><button className="ad-btn primary" disabled={busy}>{w.save}</button><button type="button" className="ad-btn" onClick={() => setForm(null)}>{w.cancel}</button></div>
        </form>
      )}
      {list === null ? <p className="ad-muted">Loading…</p> : list.length === 0 ? <div className="card ad-muted">{w.noBookings}</div> : (
        <div className="res-list">
          {list.map((r) => (
            <div key={r.id} className={`res-row ${r.status}`}>
              <div className="res-time">{indiaTime(r.reserve_at)}</div>
              <div className="res-who">
                <strong>{r.name}</strong> · {r.guests} {w.guests.toLowerCase()}{r.table_no ? ` · Table ${r.table_no}` : ""}
                <div className="ad-muted" style={{ fontSize: 13 }}>{r.phone && <a href={`tel:${r.phone}`}>{r.phone}</a>}{r.note ? ` · ${r.note}` : ""}</div>
              </div>
              <span className={`res-status ${r.status}`}>{STATUS[r.status]}</span>
              {r.status === "requested" && (
                <div className="res-actions">
                  <button type="button" className="ad-btn small success" onClick={() => answer(r, true)}>✅ Confirm</button>
                  <button type="button" className="ad-btn small danger" onClick={() => answer(r, false)}>❌ Can't</button>
                </div>
              )}
              {r.status === "booked" && (
                <div className="res-actions">
                  <button type="button" className="ad-btn small success" onClick={() => seat(r)}>{w.seatBooking}</button>
                  <button type="button" className="ad-btn small" onClick={() => { const p = partsOf(r.reserve_at); setForm({ id: r.id, name: r.name, phone: r.phone, guests: String(r.guests), date: p.date, time: p.time, table: r.table_no ? String(r.table_no) : "", note: r.note }); }}>{w.edit}</button>
                  <button type="button" className="ad-btn small" onClick={() => setStatus(r, "no_show")}>{w.noShow}</button>
                  <button type="button" className="ad-btn small danger" onClick={() => window.confirm(`Cancel ${r.name}'s booking?`) && setStatus(r, "cancelled")}>{w.cancelBooking}</button>
                </div>
              )}
              {r.phone && r.status === "booked" && (
                <a className="ad-btn small" target="_blank" rel="noreferrer" href={`https://wa.me/91${r.phone}?text=${encodeURIComponent(`Hi ${r.name}, your table for ${r.guests} at ${shop.name} is booked for ${indiaTime(r.reserve_at)}. See you soon!`)}`}>WhatsApp</a>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export default function ReservationsPage({ params }) {
  const { shopId } = use(params);
  return <ShopFrame shopId={shopId} page="reservations">{(shop) => <Reservations shop={shop} />}</ShopFrame>;
}
