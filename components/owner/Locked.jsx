import { FEATURES, FEATURE_KEYS, CORE_FEATURES, hasFeature } from "@/lib/features";
import { whatsappSalesLink } from "@/lib/site";
import { autopayLine } from "@/lib/planLine";
import { useTr } from "@/components/owner/OwnerShell";

const upgradeLink = (shop, label) => whatsappSalesLink(`Hi Paytoken, this is ${shop?.name || "my shop"}. I'd like to upgrade my plan${label ? ` to get "${label}"` : ""}.`);

// Shown in place of a feature that isn't in the shop's plan.
export default function Locked({ shop, feature, compact = false }) {
  const tr = useTr();
  const label = FEATURES[feature]?.label || "This feature";
  const wa = upgradeLink(shop, label.split(" (")[0]);
  return (
    <div className={`card locked${compact ? " compact" : ""}`} role="note">
      <div><strong>🔒 {tr(label)}</strong>
        {!compact && <p className="muted" style={{ margin: "4px 0 0" }}>{tr("Not in your current plan. Upgrade to turn it on; nothing else changes.")}</p>}</div>
      {wa && <a className="btn btn-tur" href={wa} target="_blank" rel="noreferrer">{tr("Upgrade")}</a>}
    </div>
  );
}

// Owner's settings: which plan they're on and what it includes.
export function YourPlan({ shop }) {
  const tr = useTr();
  const locked = FEATURE_KEYS.filter((k) => !hasFeature(shop, k));
  const wa = upgradeLink(shop, "");
  const line = autopayLine(shop, tr);
  return (
    <div className="card your-plan">
      <div className="row" style={{ justifyContent: "space-between" }}>
        <strong>{tr("Your plan")}{shop.plan_name ? `: ${shop.plan_name}` : ""}</strong>
        {locked.length > 0 && wa && <a className="btn btn-tur" style={{ minHeight: 36 }} href={wa} target="_blank" rel="noreferrer">{tr("Upgrade")}</a>}
      </div>
      {line && <p className={`plan-line ${line.tone}`}>{line.text}</p>}
      <ul>
        {CORE_FEATURES.map((f) => <li key={f}>✓ {tr(f)}</li>)}
        {FEATURE_KEYS.map((k) => <li key={k} className={hasFeature(shop, k) ? "" : "off"}>{hasFeature(shop, k) ? "✓" : "🔒"} {tr(FEATURES[k].label)}</li>)}
      </ul>
    </div>
  );
}
