"use client";
import { useState } from "react";
import { planPrice, yearlySaving } from "@/lib/plans";
import { rupees } from "@/lib/format";

// Plan cards with a Monthly / Yearly switch. "Choose" opens the demo form with the plan filled in.
export default function PlanCards({ plans }) {
  const hasYearly = plans.some((p) => planPrice(p, "yearly") !== null);
  const [cycle, setCycle] = useState("monthly");
  const best = plans.map(yearlySaving).filter(Boolean).sort((a, b) => b.months - a.months)[0];

  return (
    <>
      {hasYearly && (
        <div className="plan-toggle" role="group" aria-label="Billing">
          <button type="button" aria-pressed={cycle === "monthly"} onClick={() => setCycle("monthly")}>Monthly</button>
          <button type="button" aria-pressed={cycle === "yearly"} onClick={() => setCycle("yearly")}>Yearly{best ? <span>{best.text}</span> : null}</button>
        </div>
      )}
      <div className="plan-grid">
        {plans.map((p) => {
          const price = planPrice(p, cycle);
          const monthly = planPrice(p, "monthly");
          const saving = yearlySaving(p);
          const yearlyMissing = cycle === "yearly" && price === null && monthly !== null;
          return (
            <article key={p.key} className={`card plan-card${p.highlight ? " hl" : ""}`}>
              {p.badge && <span className="plan-badge">{p.badge}</span>}
              <h3>{p.name}</h3>
              {p.tagline && <p className="muted plan-tag">{p.tagline}</p>}
              <div className="plan-price">
                {yearlyMissing ? (<><b>{rupees(monthly)}</b><span>/month</span><small>Monthly only</small></>)
                  : price !== null ? (<>
                    <b>{rupees(price)}</b><span>/{cycle === "yearly" ? "year" : "month"}</span>
                    {cycle === "yearly" && saving && <small className="save">{saving.text} · about {rupees(Math.round(price / 12))}/month</small>}
                    {cycle === "monthly" && saving && <small>or {rupees(planPrice(p, "yearly"))}/year ({saving.text})</small>}
                  </>) : (<><b className="ask">Price on request</b><small>We suggest the right price after a free demo</small></>)}
              </div>
              {p.setup_fee > 0 && <p className="plan-setup">+ one-time setup {rupees(p.setup_fee)} <span className="muted">(QR stand, menu setup, staff training)</span></p>}
              {p.setup_fee === 0 && <p className="plan-setup">✓ Free setup</p>}
              <ul className="plan-features">{(p.features || []).map((f) => <li key={f}>{f}</li>)}</ul>
              <a className={`btn ${p.highlight ? "btn-red" : "btn-soft"} plan-cta`} href={`/?plan=${encodeURIComponent(p.key)}&cycle=${cycle}#demo`}>
                {price === null && !yearlyMissing ? "Get my price" : `Choose ${p.name}`}
              </a>
            </article>
          );
        })}
      </div>
      <p className="muted plan-note">Prices are per shop, per month. Cancel any time{hasYearly ? "; yearly plans are paid in advance" : ""}. See our <a href="/refund-policy">refund policy</a>.</p>
    </>
  );
}
