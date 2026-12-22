"use client";
import { useEffect, useState } from "react";
import { supabaseBrowser } from "@/lib/supabaseBrowser";
import { rupees } from "@/lib/format";

const day = (t) => (t ? new Date(t).toLocaleDateString("en-IN", { timeZone: "Asia/Kolkata", day: "numeric", month: "short" }) : "");
const STATUS = { SUCCESS: "✅ In your bank", PENDING_WITH_BANK: "⏳ On the way to bank", PENDING: "⏳ On the way", FAILED: "⚠️ Failed: call Cashfree" };

// "Where is my money?": UPI collected today, and Cashfree's transfers to the shop's bank this week.
export default function MoneyToBank({ shop }) {
  const [d, setD] = useState(null);
  useEffect(() => {
    if (!["owner", "manager"].includes(shop.role || "owner")) return;
    supabaseBrowser().auth.getSession().then(({ data }) => fetch(`/api/shops/${shop.id}/settlements`, { headers: { Authorization: `Bearer ${data.session?.access_token || ""}` } }))
      .then((r) => (r.ok ? r.json() : null)).then(setD).catch(() => {});
  }, [shop.id, shop.role]);
  if (!d || d.note === "notLive") return null;
  return (
    <div className="card money-bank" style={{ display: "grid", gap: 10 }}>
      <h3 style={{ margin: 0 }}>🏦 Money to your bank</h3>
      <p style={{ margin: 0 }}>UPI collected today: <b>{rupees(d.online)}</b>. Cashfree sends it to your bank, usually the next working day.</p>
      {d.note === "noAccount" && <p className="ad-muted" style={{ margin: 0 }}>Connect your own Cashfree account (Settings → Online payments) to see bank transfers here.</p>}
      {d.note === "cashfreeDown" && <p className="ad-muted" style={{ margin: 0 }}>Couldn&apos;t reach Cashfree right now. Check again later, or see Settlements in your Cashfree dashboard.</p>}
      {d.settlements?.length > 0 ? (
        <ul className="money-bank-list">
          {d.settlements.map((s) => (
            <li key={s.id || s.utr}>
              <span><b>{rupees(Math.round(s.amount))}</b> · {day(s.at)}</span>
              <span>{STATUS[s.status] || s.status}{s.utr ? <small> · UTR {s.utr}</small> : null}</span>
            </li>
          ))}
        </ul>
      ) : !d.note && <p className="ad-muted" style={{ margin: 0 }}>No bank transfers in the last 7 days yet.</p>}
    </div>
  );
}
