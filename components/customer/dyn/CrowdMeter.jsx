// Live crowd meter: how busy the shop is right now, from the orders still being made (menu API → shop.wait).
export default function CrowdMeter({ wait, t }) {
  if (!wait) return null;
  const min = Math.max(0, Math.round(wait.min || 0));
  const level = !wait.orders ? "none" : min <= 5 ? "low" : min <= 12 ? "mid" : "high";
  const pct = { none: 8, low: 33, mid: 66, high: 100 }[level];
  const text = level === "none" ? t.dyn.crowd.none : t.dyn.crowd[level](min);
  return (
    <div className={`dyn-crowd lv-${level}`} role="status" aria-live="polite">
      <div className="dyn-crowd-top"><span><i className="dyn-live-dot" aria-hidden="true" />{t.dyn.crowdTitle}</span><b>{text}</b></div>
      <div className="dyn-crowd-bar" aria-hidden="true"><span style={{ width: `${pct}%` }} /></div>
    </div>
  );
}
