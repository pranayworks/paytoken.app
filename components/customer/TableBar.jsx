"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { rupees } from "@/lib/format";
import Sheet from "@/components/customer/Sheet";

const ICON = { waiter: "🙋", water: "💧", bill: "🧾" };

// Shown when the menu was opened from a table's QR: the table number and a "Call waiter" button.
export default function TableBar({ shopId, table, t }) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState(null); // { ok, text }
  const [tab, setTab] = useState(null); // this phone's open bill at this table: { href, due }
  // If this phone already ordered at this table, offer "View bill & pay" (checked with the server, so an old
  // visit to the same table shows nothing once that bill is closed).
  useEffect(() => {
    let saved = null;
    try { saved = JSON.parse(localStorage.getItem(`pt_tab_${shopId}_${table}`) || "null"); } catch {}
    if (!saved?.orderId || Date.now() - saved.at > 8 * 3600000) return;
    fetch(`/api/orders/${saved.orderId}?c=${encodeURIComponent(saved.code)}`, { cache: "no-store" }).then((r) => (r.ok ? r.json() : null)).then((d) => {
      const b = d?.tableBill;
      if (!b || b.status === "closed") { try { localStorage.removeItem(`pt_tab_${shopId}_${table}`); localStorage.removeItem(`pt_mine_${shopId}_${table}`); } catch {} return; }
      setTab({ href: `/s/${shopId}/o/${saved.orderId}?c=${encodeURIComponent(saved.code)}`, amount: b.amount, paid: b.status === "paid" });
    }).catch(() => {});
  }, [shopId, table]);

  const call = async (reason) => {
    setBusy(true);
    try {
      const r = await fetch(`/api/shops/${shopId}/waiter`, {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ table, reason }),
      });
      setMsg(r.ok ? { ok: true, text: t.called(table) } : { ok: false, text: t.callFailed });
    } catch {
      setMsg({ ok: false, text: t.callFailed });
    }
    setBusy(false);
    setOpen(false);
    setTimeout(() => setMsg(null), 8000);
  };

  return (
    <div className="table-bar">
      <div className="wrap">
        <div>
          <strong>🍽️ {t.table(table)}</strong>
          <div className="muted" style={{ fontSize: 14 }}>{msg ? <span className={msg.ok ? "okmsg" : "err"} role="status">{msg.text}</span> : t.tableServe}</div>
        </div>
        <div className="row" style={{ gap: 8, justifyContent: "flex-end", flexWrap: "wrap" }}>
          {tab && !tab.paid && <Link className="btn-call bill" href={tab.href}>🧾 {t.viewBill} · {rupees(tab.amount)}</Link>}
          <button type="button" className="btn-call" onClick={() => setOpen(true)}>🙋 {t.callWaiter}</button>
        </div>
      </div>
      {open && (
        <Sheet title={t.callWhat} onClose={() => setOpen(false)} busy={busy} closeLabel={t.close}>
          <div className="call-reasons">
            {["waiter", "water", "bill"].map((r) => (
              <button key={r} type="button" disabled={busy} onClick={() => call(r)}><span aria-hidden="true">{ICON[r]}</span>{t.reasons[r]}</button>
            ))}
          </div>
        </Sheet>
      )}
    </div>
  );
}
