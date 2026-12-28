"use client";
import { useEffect, useState } from "react";
import Logo from "@/components/brand/Logo";

// Full-screen loading screen: the Paytoken logo in the middle, with the yellow "token" pill pulsing
// and a token-ticket bar filling underneath. Works on light and dark screens; calm when the phone asks for less motion.
// If it is still loading after 12 seconds (slow internet, a stuck page), it offers a Reload button,
// so nobody is ever left looking at an empty screen.
export default function PaytokenLoader({ label = "Loading…" }) {
  const [slow, setSlow] = useState(false);
  useEffect(() => { const t = setTimeout(() => setSlow(true), 12000); return () => clearTimeout(t); }, []);
  return (
    <div className="pt-loader" role="status" aria-live="polite">
      <div className="pt-loader-mark">
        <span className="pt-loader-ring" aria-hidden="true" />
        <Logo variant="onLight" height={40} title="Paytoken" className="pt-loader-logo" />
      </div>
      <div className="pt-loader-bar" aria-hidden="true"><span /></div>
      <p className="pt-loader-text">{label}</p>
      {slow && (
        <div className="pt-loader-slow">
          <p>Taking longer than usual. Please check your internet.</p>
          <button type="button" className="btn btn-red" onClick={() => window.location.reload()}>Reload</button>
        </div>
      )}
    </div>
  );
}
