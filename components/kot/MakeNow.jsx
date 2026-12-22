"use client";
import { useTr } from "@/components/owner/OwnerShell";
import { makeList } from "@/lib/makeList";

// Rush hour: everything still to make, added up, so the kitchen makes it in batches.

export default function MakeNow({ orders }) {
  const tr = useTr();
  const rows = makeList(orders);
  if (orders.length < 2 || !rows.length) return null; // only useful when there's more than one order waiting
  return (
    <div className="make-now" role="region" aria-label={tr("Make now")}>
      <b>🔥 {tr("Make now ({n} orders)", { n: orders.length })}</b>
      <div className="make-now-list">
        {rows.map((r) => (
          <span key={r.name} className="make-now-item">
            <strong>{r.qty}</strong> {r.name}
            {r.notes.size > 0 && <small> ({[...r.notes].map(([n, q]) => `${q} ${n.toLowerCase()}`).join(", ")})</small>}
          </span>
        ))}
      </div>
    </div>
  );
}
