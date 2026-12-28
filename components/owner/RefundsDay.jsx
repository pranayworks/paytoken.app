"use client";
import { useEffect, useState } from "react";
import { supabaseBrowser } from "@/lib/supabaseBrowser";
import { rupees } from "@/lib/format";

const HOW = { wallet: "👛 back to wallet", online: "📲 back to UPI", cash: "💵 cash back", unpaid: "➖ taken off bill", test: "test" };
const STATUS = { SUCCESS: "✓ reached", PENDING: "on the way", CANCELLED: "⚠️ failed", ONHOLD: "⚠️ on hold" };

// The day's refunds (items that ran out after paying): total, what ran out most, and each refund with who did it.
export default function RefundsDay({ shop, day }) {
  const [rows, setRows] = useState(null);
  useEffect(() => {
    if (!day) return;
    setRows(null);
    supabaseBrowser().from("orders").select("token, refunds").eq("shop_id", shop.id).eq("day", day).gt("refunded_amount", 0).order("token")
      .then(({ data, error }) => setRows(error ? [] : (data || []).flatMap((o) => (o.refunds || []).map((r) => ({ ...r, token: o.token })))));
  }, [shop.id, day]);
  if (!rows?.length) return null;
  const total = rows.reduce((n, r) => n + (r.amount || 0), 0);
  const cash = rows.filter((r) => r.how === "cash").reduce((n, r) => n + (r.amount || 0), 0);
  const byItem = {};
  for (const r of rows) for (const it of r.items || []) byItem[it.name] = (byItem[it.name] || 0) + it.qty;
  const top = Object.entries(byItem).sort((a, b) => b[1] - a[1]);
  return (
    <div className="card" style={{ display: "grid", gap: 10 }}>
      <h3 style={{ margin: 0 }}>↩️ Refunds: {rupees(total)} <span className="muted" style={{ fontSize: 14, fontWeight: 400 }}>({rows.length}{cash ? ` · ${rupees(cash)} given back in cash` : ""})</span></h3>
      <div className="muted" style={{ fontSize: 14 }}>Ran out: {top.map(([n, q]) => `${n} ×${q}`).join(", ")}. Make more of these tomorrow.</div>
      <ul style={{ margin: 0, paddingLeft: 20, fontSize: 14 }}>
        {rows.map((r, i) => (
          <li key={i}>
            #{r.token} · <b>{rupees(r.amount)}</b> · {(r.items || []).map((x) => `${x.qty} × ${x.name}`).join(", ")} · {HOW[r.how] || r.how}
            {r.how === "online" ? ` (${STATUS[r.status] || "on the way"})` : ""} · {new Date(r.at).toLocaleTimeString("en-IN", { timeZone: "Asia/Kolkata", hour: "numeric", minute: "2-digit" })} · {r.by || r.role}
          </li>
        ))}
      </ul>
    </div>
  );
}
