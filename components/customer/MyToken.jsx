"use client";
import { useEffect, useState } from "react";
import Link from "next/link";

// "Your token #12 is being made": shown at the top of the menu when this phone has an order today
// that isn't collected yet (customers often close the page, then scan the QR again).
export default function MyToken({ shopId, t }) {
  const [o, setO] = useState(null);
  useEffect(() => {
    let saved;
    try { saved = JSON.parse(localStorage.getItem(`pt_tok_${shopId}`) || "null"); } catch {}
    const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date());
    if (!saved?.id || saved.day !== today) return;
    let live = true;
    const load = () => fetch(`/api/orders/${saved.id}?c=${encodeURIComponent(saved.c)}`, { cache: "no-store" }).then((r) => (r.ok ? r.json() : null))
      .then((d) => { if (!live) return; if (d && d.status === "paid" && d.token) setO({ ...d, href: `/s/${shopId}/o/${saved.id}?c=${encodeURIComponent(saved.c)}` }); else setO(null); }).catch(() => {});
    load();
    const id = setInterval(load, 20000);
    return () => { live = false; clearInterval(id); };
  }, [shopId]);
  if (!o) return null;
  return (
    <Link href={o.href} className={`my-token${o.ready ? " ready" : ""}`}>
      <span className="my-token-num">#{o.token}</span>
      <span><b>{o.ready ? t.myTokenReady : t.myTokenMaking}</b><small>{t.myTokenOpen}</small></span>
      <span aria-hidden="true">›</span>
    </Link>
  );
}
