"use client";

// Loads Cashfree's checkout script and opens the payment page in the same tab.
// After paying, Cashfree sends the customer back to the token page (return_url).
let loading;
function loadSdk() {
  if (window.Cashfree) return Promise.resolve(window.Cashfree);
  loading ||= new Promise((resolve, reject) => {
    const s = document.createElement("script");
    s.src = "https://sdk.cashfree.com/js/v3/cashfree.js";
    s.onload = () => resolve(window.Cashfree);
    s.onerror = () => { loading = null; reject(new Error("Could not load the payment page. Check your internet and try again.")); };
    document.head.appendChild(s);
  });
  return loading;
}

// Start loading Cashfree's script early (when the cart opens), so "Pay" opens the payment page without waiting.
export function preloadCashfree() {
  if (typeof window === "undefined") return;
  // Open the network connections to Cashfree now (name lookup + secure handshake), so its page opens faster.
  for (const host of ["https://sdk.cashfree.com", "https://payments.cashfree.com", "https://api.cashfree.com"]) {
    if (document.querySelector(`link[rel=preconnect][href="${host}"]`)) continue;
    const l = document.createElement("link"); l.rel = "preconnect"; l.href = host; l.crossOrigin = "anonymous";
    document.head.appendChild(l);
  }
  loadSdk().catch(() => {});
  // Wake our own order server too (no cold start when Pay is tapped).
  fetch("/api/orders", { method: "GET", cache: "no-store" }).catch(() => {});
}

export async function openCashfreeCheckout({ paymentSessionId, env }) {
  const Cashfree = await loadSdk();
  const cashfree = Cashfree({ mode: env === "production" ? "production" : "sandbox" });
  return cashfree.checkout({ paymentSessionId, redirectTarget: "_self" });
}

// Opens Cashfree's AutoPay approval page (UPI AutoPay / eNACH / card) for the shop's Paytoken plan.
export async function openAutopayCheckout({ sessionId, env }) {
  const Cashfree = await loadSdk();
  const cashfree = Cashfree({ mode: env === "production" ? "production" : "sandbox" });
  return cashfree.subscriptionsCheckout({ subsSessionId: sessionId, redirectTarget: "_self" });
}
