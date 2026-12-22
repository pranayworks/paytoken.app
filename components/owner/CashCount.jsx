"use client";
import { useMemo, useState } from "react";
import { Banknote } from "lucide-react";
import { supabaseBrowser } from "@/lib/supabaseBrowser";
import { rupees } from "@/lib/format";
import { useTr } from "@/components/owner/OwnerShell";

const NOTES = [500, 200, 100, 50, 20, 10];

// Closing cash count at the counter. "Blind": the expected amount is shown only after the count is saved,
// so the person counting can't make the numbers match. The server works out what was expected.
export default function CashCount({ shop }) {
  const tr = useTr();
  const [open, setOpen] = useState(false);
  const [byNotes, setByNotes] = useState(true);
  const [counts, setCounts] = useState({});
  const [coins, setCoins] = useState("");
  const [total, setTotal] = useState("");
  const [opening, setOpening] = useState(() => { try { return localStorage.getItem(`pt_float_${shop.id}`) || ""; } catch { return ""; } });
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [res, setRes] = useState(null);
  const [err, setErr] = useState("");
  const counted = useMemo(() => byNotes
    ? NOTES.reduce((s, n) => s + n * (Number(counts[n]) || 0), 0) + (Number(coins) || 0)
    : Number(total) || 0, [byNotes, counts, coins, total]);
  if (!["owner", "manager", "cashier"].includes(shop.role)) return null;

  const save = async (e) => {
    e.preventDefault();
    if (!window.confirm(`Save cash count: ${rupees(counted)} in the drawer${Number(opening) ? ` (start of day ${rupees(Number(opening))})` : ""}? You can't change it after.`)) return;
    setBusy(true); setErr("");
    const { data, error } = await supabaseBrowser().rpc("cash_tally_save", { p_shop: shop.id, p_opening: Number(opening) || 0, p_counted: counted, p_note: note.trim() });
    setBusy(false);
    if (error) return setErr(/cash_tally_save|function/.test(error.message || "") ? "Cash check needs the latest database update (027). Ask Paytoken to run it." : "Could not save. Please try again.");
    try { localStorage.setItem(`pt_float_${shop.id}`, String(Number(opening) || 0)); } catch {}
    setRes(data);
    // Short (or ₹100+ over): the owner hears at once by email. Never holds up the counter.
    supabaseBrowser().auth.getSession().then(({ data: sd }) => fetch(`/api/shops/${shop.id}/cash-alert`, { method: "POST", headers: { Authorization: `Bearer ${sd.session?.access_token || ""}` } })).catch(() => {});
  };
  const reset = () => { setRes(null); setCounts({}); setCoins(""); setTotal(""); setNote(""); setOpen(false); };

  if (!open) {
    return <button type="button" className="prn-bar" onClick={() => setOpen(true)}><span className="prn-pill"><Banknote size={16} aria-hidden="true" /> {tr("Count cash (closing check)")}</span><span className="ad-muted">{tr("Catches cash shortfalls")}</span></button>;
  }
  if (res) {
    const d = res.difference;
    return (
      <div className={`card cash-result ${d < 0 ? "short" : d > 0 ? "extra" : "ok"}`} role="status">
        <h3 style={{ margin: 0 }}>{d < 0 ? tr("{amt} short", { amt: rupees(-d) }) : d > 0 ? tr("{amt} extra", { amt: rupees(d) }) : tr("Cash matches ✓")}</h3>
        <table className="cash-table"><tbody>
          <tr><td>{tr("Start of day cash")}</td><td>{rupees(res.opening)}</td></tr>
          <tr><td>{tr("Cash sales recorded in Paytoken")}</td><td>{rupees(res.expected_sales)}</td></tr>
          <tr><th>{tr("Should be in the drawer")}</th><th>{rupees(res.opening + res.expected_sales)}</th></tr>
          <tr><td>{tr("Counted")}</td><td>{rupees(res.counted)}</td></tr>
        </tbody></table>
        <p className="ad-muted" style={{ margin: 0 }}>{d < 0 ? "Check for cash orders not marked \"Cash received\", change given wrongly, or missing cash. The owner can see this count." : "Saved. The owner can see this count in the Sales report."}</p>
        <button type="button" className="btn-soft" onClick={reset}>{tr("Done")}</button>
      </div>
    );
  }
  const num = (v, set) => <input inputMode="numeric" value={v} onChange={(e) => set(e.target.value.replace(/\D/g, "").slice(0, 7))} />;
  return (
    <form className="card cash-count" onSubmit={save}>
      <div className="row" style={{ justifyContent: "space-between", gap: 8 }}>
        <h3 style={{ margin: 0 }}>{tr("Closing cash count")}</h3>
        <button type="button" className="btn-soft" onClick={() => setOpen(false)}>{tr("Close")}</button>
      </div>
      <p className="ad-muted" style={{ margin: 0 }}>{tr("Count the cash in the drawer. The expected amount shows after you save.")}</p>
      <label className="cash-line">{tr("Cash at the start of the day (change float)")} {num(opening, setOpening)}</label>
      <div className="row" style={{ gap: 8 }}>
        <button type="button" className={byNotes ? "btn-ok" : "btn-soft"} aria-pressed={byNotes} onClick={() => setByNotes(true)}>{tr("Count by notes")}</button>
        <button type="button" className={!byNotes ? "btn-ok" : "btn-soft"} aria-pressed={!byNotes} onClick={() => setByNotes(false)}>{tr("Enter total")}</button>
      </div>
      {byNotes ? (
        <div className="cash-notes">
          {NOTES.map((n) => (
            <label key={n} className="cash-line">₹{n} × {num(counts[n] || "", (v) => setCounts({ ...counts, [n]: v }))}<span>{rupees(n * (Number(counts[n]) || 0))}</span></label>
          ))}
          <label className="cash-line">{tr("Coins (₹ total)")} {num(coins, setCoins)}<span>{rupees(Number(coins) || 0)}</span></label>
        </div>
      ) : (
        <label className="cash-line">{tr("Total cash in the drawer (₹)")} {num(total, setTotal)}</label>
      )}
      <label className="cash-line">{tr("Note (optional)")} <input value={note} maxLength={200} onChange={(e) => setNote(e.target.value)} placeholder="e.g. evening shift, Ravi" /></label>
      <div className="row" style={{ justifyContent: "space-between", gap: 8 }}>
        <strong style={{ fontSize: 20 }}>{tr("Counted: {amt}", { amt: rupees(counted) })}</strong>
        <button type="submit" className="btn btn-red" disabled={busy}>{busy ? tr("Saving…") : tr("Save count")}</button>
      </div>
      {err && <p role="alert" style={{ margin: 0, color: "#b91c1c", fontWeight: 600 }}>{err}</p>}
    </form>
  );
}
