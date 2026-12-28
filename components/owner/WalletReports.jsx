"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { useTr } from "@/components/owner/OwnerShell";
import { api } from "@/components/owner/WalletSettings";

const rs = (n) => `₹${Number(n || 0).toLocaleString("en-IN")}`;

// Overview: the wallet at a glance, with a red banner when customers are waiting for their money back.
export function WalletOverview({ shop }) {
  const tr = useTr();
  const [d, setD] = useState(null);
  useEffect(() => { if (shop.wallet_on || shop.role === "owner") api(shop.id, "GET", null, "?days=1").then(setD).catch(() => {}); }, [shop.id, shop.wallet_on, shop.role]);
  if (!d || (!d.on && !d.totals.wallets)) return null;
  const p = d.period;
  return (
    <section className="card wallet-ov" aria-label={tr("Prepaid wallet")}>
      {d.counter?.length > 0 && <Link className="wallet-ov-alert" href={`/dashboard/${shop.id}/kot`}>💵 {tr("{n} customer(s) will pay cash at the counter for their wallet. Tap to add.", { n: d.counter.length })}</Link>}
      {d.pending > 0 && <Link className="wallet-ov-alert" href={`/dashboard/${shop.id}/${shop.role === "owner" ? "settings#wallet" : "kot"}`}>💸 {tr("{n} customer(s) asked for wallet money back. Tap to approve.", { n: d.pending })}</Link>}
      <h3 style={{ margin: 0 }}>👛 {tr("Wallet today")}</h3>
      <div className="wallet-stats wallet-stats-4">
        <div><b>{rs(d.totals.balance)}</b><span>{tr("Money held for customers")}</span></div>
        <div><b>{rs(p.upiIn + p.cashIn)}</b><span>{tr("Added today")} ({tr("UPI")} {rs(p.upiIn)} · {tr("Cash")} {rs(p.cashIn)})</span></div>
        <div><b>{rs(p.spent - p.orderRefunds)}</b><span>{tr("Paid from wallet today")}</span></div>
        <div><b>{rs(p.paidBack)}</b><span>{tr("Given back today")}</span></div>
      </div>
    </section>
  );
}

// Sales report: wallet money for today / 7 / 30 days, explained so the owner isn't confused with sales.
export function WalletReport({ shop }) {
  const tr = useTr();
  const [days, setDays] = useState(1);
  const [d, setD] = useState(null);
  useEffect(() => { api(shop.id, "GET", null, `?days=${days}`).then(setD).catch(() => setD(null)); }, [shop.id, days]);
  if (!d || (!d.on && !d.totals.wallets)) return null;
  const p = d.period;
  const rows = [
    [tr("Added by UPI (to your account)"), p.upiIn],
    [tr("Added in cash (in your drawer)"), p.cashIn],
    [tr("Bonus you gave"), p.bonus],
    [tr("Paid for orders from wallet (already in sales above)"), p.spent - p.orderRefunds],
    [tr("Money given back to customers"), p.paidBack],
    [tr("Bonus removed on money back"), p.bonusVoid],
  ];
  return (
    <section className="card" aria-labelledby="wallet-rep-h" style={{ display: "grid", gap: 10 }}>
      <div className="row" style={{ justifyContent: "space-between", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
        <h3 id="wallet-rep-h" style={{ margin: 0 }}>👛 {tr("Prepaid wallet")}</h3>
        <div className="seg" role="group" aria-label={tr("Period")}>
          {[[1, tr("Today")], [7, tr("Last 7 days")], [30, tr("Last 30 days")]].map(([k, l]) => <button key={k} type="button" aria-pressed={days === k} onClick={() => setDays(k)}>{l}</button>)}
        </div>
      </div>
      <table className="wallet-rep"><tbody>
        {rows.map(([l, v]) => <tr key={l}><td>{l}</td><td><b>{rs(v)}</b></td></tr>)}
        <tr className="total"><td>{tr("Money held for customers now")}</td><td><b>{rs(d.totals.balance)}</b></td></tr>
      </tbody></table>
      <small className="muted">{tr("Top-ups are money you received in advance. They become sales only when the customer orders and pays from the wallet. The money held is food you still owe your customers.")}</small>
    </section>
  );
}
