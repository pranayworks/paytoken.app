import { getPlans } from "@/lib/plansData";
import PlanCards from "./PlanCards";
import { supabaseAdmin } from "@/lib/supabaseAdmin";

const FOUNDING_SPOTS = 10;

// How many founding-offer spots are still open (shops on the "founding" plan count as taken).
async function foundingLeft() {
  try {
    const { count, error } = await supabaseAdmin().from("shops").select("id", { count: "exact", head: true }).eq("plan_key", "founding");
    if (error) return null;
    return Math.max(0, FOUNDING_SPOTS - (count || 0));
  } catch { return null; }
}

// How pricing works, used when no plans are shown on the website.
const steps = [
  ["Free demo at your shop", "We show it working with your own menu. No payment, no signing anything."],
  ["A plan that fits your sales", "Small stall or busy canteen, we suggest a price based on your daily orders."],
  ["You see the full price first", "Everything is explained before you start. Nothing is added later without asking you."],
];

// Subscription plans, managed in the admin panel (Plans & pricing).
export default async function Pricing() {
  const { plans } = await getPlans({ website: true });
  const founding = plans.find((p) => p.key === "founding");
  const left = founding ? await foundingLeft() : null;
  return (
    <section className="mk-sec mk-alt" id="pricing">
      <div className="wrap">
        <h2>Simple monthly plans</h2>
        <p className="sub">One simple monthly price per shop. No hidden charges. Every plan starts with a free demo at your shop.</p>
        {founding && left !== null && (
          <div className={`mk-founding${left === 0 ? " full" : ""}`} role="status">
            {left > 0 ? (
              <><strong>Founding offer: {left} of {FOUNDING_SPOTS} spots left</strong><span>The first {FOUNDING_SPOTS} shops get the {founding.name} plan at a locked price.</span>
                <span className="mk-spots" aria-hidden="true">{Array.from({ length: FOUNDING_SPOTS }, (_, i) => <i key={i} className={i < FOUNDING_SPOTS - left ? "taken" : ""} />)}</span></>
            ) : <strong>All {FOUNDING_SPOTS} founding spots are taken. Thank you!</strong>}
          </div>
        )}
        {plans.length > 0 ? <PlanCards plans={plans} /> : (
          <>
            <div className="mk-steps">
              {steps.map(([t, d]) => <div className="card" key={t}><h3 style={{ fontSize: 19 }}>{t}</h3><p className="muted" style={{ margin: 0 }}>{d}</p></div>)}
            </div>
            <div className="mk-cta"><a href="/#demo" className="btn btn-red">Get my price</a></div>
          </>
        )}
      </div>
    </section>
  );
}
