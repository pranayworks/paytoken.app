"use client";
import { supabaseBrowser } from "@/lib/supabaseBrowser";
import { useTr } from "@/components/owner/OwnerShell";

// What each locked page does in a real shop (shown instead of the page in the demo).
export const DEMO_LOCKED_PAGES = {
  qr: ["Download your shop's QR stickers and posters (A4, A5, table tent)", "Each QR is unique to your shop", "Table QR codes for dine-in"],
  settings: ["Shop name, timings and holidays", "UPI and cash options, money straight to your bank", "WhatsApp summary, rewards for regulars, GST bills, printer"],
};

// Yellow strip on every page of the demo shop.
export function DemoBar({ shop }) {
  const tr = useTr();
  const exit = async () => {
    await supabaseBrowser().auth.signOut({ scope: "local" }).catch(() => {});
    window.location.href = "/demo";
  };
  return (
    <div className="demo-bar" role="note">
      <span><strong>👀 {tr("Demo shop")}</strong> · {tr("Sample data, pretend payments. It starts fresh every few hours.")}</span>
      <span className="demo-bar-links">
        <a className="btn" href={`/s/${shop.id}`} target="_blank" rel="noreferrer">📱 {tr("Order as a customer")}</a>
        <a className="btn btn-red" href="/contact">{tr("Get Paytoken")}</a>
        <button type="button" className="btn-soft" onClick={exit}>{tr("Exit demo")}</button>
      </span>
    </div>
  );
}

export function DemoLocked({ page }) {
  const tr = useTr();
  return (
    <div className="card demo-locked">
      <div style={{ fontSize: 36 }} aria-hidden="true">🔒</div>
      <h2>{tr("Locked in the demo")}</h2>
      <p style={{ margin: 0 }}>{tr("In your own shop, this page lets you:")}</p>
      <ul>{DEMO_LOCKED_PAGES[page].map((x) => <li key={x}>{tr(x)}</li>)}</ul>
      <a className="btn btn-red" href="/contact">{tr("Get Paytoken for your shop")}</a>
    </div>
  );
}
