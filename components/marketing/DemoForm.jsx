"use client";
import { useEffect, useState } from "react";
import { planPrice } from "@/lib/plans";
import { rupees } from "@/lib/format";
import { whatsappSalesLink } from "@/lib/site";

const TYPES = ["Tea / coffee stall", "Tiffin centre", "Juice / beverages", "Fast food", "Bakery / sweets", "Restaurant", "Other"];

// "Book a free demo": saves the lead and offers WhatsApp for a faster reply.
export default function DemoForm({ plans = [] }) {
  const [f, setF] = useState({ name: "", phone: "", shopName: "", shopType: TYPES[0], area: "", message: "", preferredAt: "", website: "", plan: "", cycle: "monthly" });
  // Coming from "Choose plan" on the pricing page: /?plan=busy&cycle=yearly#demo
  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    const key = q.get("plan");
    if (key && plans.some((p) => p.key === key)) setF((v) => ({ ...v, plan: key, cycle: q.get("cycle") === "yearly" ? "yearly" : "monthly" }));
    if (window.location.hash === "#demo") setTimeout(() => document.getElementById("demo")?.scrollIntoView({ behavior: "smooth", block: "start" }), 150);
  }, [plans]);
  const optionLabel = (p) => {
    const m = planPrice(p, "monthly"), y = planPrice(p, "yearly");
    return `${p.name}${m !== null ? ` · ${rupees(m)}/month` : ""}${y !== null ? ` or ${rupees(y)}/year` : ""}`;
  };
  const [state, setState] = useState({ busy: false, done: false, error: "" });
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  // "Use my location": puts a Google Maps link to where they are into Area, so we can find the shop.
  const [locating, setLocating] = useState(false);
  const useMyLocation = () => {
    if (!navigator.geolocation) return;
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (p) => { setLocating(false); setF((x) => ({ ...x, area: `https://maps.google.com/?q=${p.coords.latitude.toFixed(5)},${p.coords.longitude.toFixed(5)}` })); },
      () => { setLocating(false); alert("Couldn't get your location. Please allow location, or type your area."); },
      { enableHighAccuracy: true, timeout: 12000 },
    );
  };
  const wa = whatsappSalesLink(`Hi Paytoken! I'd like a demo for my shop${f.shopName ? ` "${f.shopName}"` : ""}${f.area ? ` in ${f.area}` : ""}.`);

  const submit = async (e) => {
    e.preventDefault();
    setState({ busy: true, done: false, error: "" });
    const res = await fetch("/api/leads", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(f) }).catch(() => null);
    const json = await res?.json().catch(() => ({}));
    if (res?.ok) setState({ busy: false, done: true, error: "" });
    else setState({ busy: false, done: false, error: json?.error || "Could not send. Please try again." });
  };

  return (
    <section className="mk-sec mk-alt" id="demo">
      <div className="wrap" style={{ maxWidth: 760 }}>
        <h2>Book a free demo</h2>
        <p className="sub">We'll visit your shop, set up your menu and QR, and show your staff how it works. No obligation.</p>
        {state.done ? (
          <div className="card" role="status">
            <h3 style={{ fontSize: 22 }}>Thank you! 🙏</h3>
            <p style={{ marginBottom: 0 }}>We've got your request and will call you soon on {f.phone}.</p>
            {wa && <a href={wa} target="_blank" rel="noreferrer" className="btn" style={{ marginTop: 12, background: "#25d366", color: "#08321a" }}>Message us on WhatsApp</a>}
          </div>
        ) : (
          <form onSubmit={submit} className="card mk-form">
            <label>Your name<input required minLength={2} maxLength={80} value={f.name} onChange={set("name")} autoComplete="name" /></label>
            <label>Mobile number<input required type="tel" inputMode="numeric" maxLength={10} value={f.phone}
              onChange={(e) => setF({ ...f, phone: e.target.value.replace(/\D/g, "").slice(0, 10) })} placeholder="9876543210" autoComplete="tel-national" /></label>
            <label>Shop name<input required minLength={2} maxLength={100} value={f.shopName} onChange={set("shopName")} /></label>
            <label>Type of shop<select value={f.shopType} onChange={set("shopType")}>{TYPES.map((t) => <option key={t}>{t}</option>)}</select></label>
            <label>Area / city
              <span style={{ display: "flex", gap: 6 }}>
                <input maxLength={100} value={f.area} onChange={set("area")} placeholder="e.g. Gachibowli, Hyderabad" style={{ flex: 1, minWidth: 0 }} />
                <button type="button" className="btn-soft" style={{ whiteSpace: "nowrap", padding: "0 10px" }} disabled={locating} onClick={useMyLocation}>{locating ? "…" : "📍 Use my location"}</button>
              </span>
            </label>
            {plans.length > 0 && (
              <label>Plan you&apos;re interested in
                <select value={f.plan ? `${f.plan}|${f.cycle}` : ""} onChange={(e) => { const [plan, cycle] = e.target.value.split("|"); setF({ ...f, plan: plan || "", cycle: cycle || "monthly" }); }}>
                  <option value="">Not sure yet</option>
                  {plans.map((p) => [
                    <option key={`${p.key}m`} value={`${p.key}|monthly`}>{optionLabel(p)}{planPrice(p, "yearly") !== null ? " (pay monthly)" : ""}</option>,
                    planPrice(p, "yearly") !== null ? <option key={`${p.key}y`} value={`${p.key}|yearly`}>{p.name} · pay yearly</option> : null,
                  ])}
                </select>
              </label>
            )}
            <label>Preferred day &amp; time (optional)<input type="datetime-local" value={f.preferredAt} onChange={set("preferredAt")} /></label>
            <label className="full">Anything you'd like us to know? (optional)
              <textarea rows={3} maxLength={500} value={f.message} onChange={set("message")} placeholder="e.g. about 200 teas a day, rush at 5 pm" /></label>
            <label className="hp" aria-hidden="true">Website<input tabIndex={-1} autoComplete="off" value={f.website} onChange={set("website")} /></label>
            {state.error && <p className="err full" role="alert" style={{ margin: 0 }}>{state.error}</p>}
            <div className="row full">
              <button className="btn-red" style={{ minHeight: 50, fontSize: 17, flex: "1 1 200px" }} disabled={state.busy}>{state.busy ? "Sending…" : "Book my free demo"}</button>
              {wa && <a href={wa} target="_blank" rel="noreferrer" className="btn" style={{ minHeight: 50, background: "#25d366", color: "#08321a", flex: "1 1 200px" }}>Or WhatsApp us</a>}
            </div>
          </form>
        )}
      </div>
    </section>
  );
}
