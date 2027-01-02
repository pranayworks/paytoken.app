"use client";
import Logo from "@/components/brand/Logo";
import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { LayoutDashboard, Store, Inbox, Footprints, Megaphone, Star, LogOut, Menu, X, ExternalLink, History, Wallet, Tags, LifeBuoy, TrendingUp, UtensilsCrossed } from "lucide-react";
import RenewalAlert from "./RenewalAlert";
import { useOwner } from "@/components/owner/useOwner";
import { supabaseBrowser } from "@/lib/supabaseBrowser";
import PaytokenLoader from "@/components/brand/PaytokenLoader";

const NAV = [
  ["/admin", "Overview", LayoutDashboard],
  ["/admin/clients", "Clients", Store],
  ["/admin/revenue", "Revenue", TrendingUp],
  ["/admin/payments", "Payments", Wallet],
  ["/admin/plans", "Plans & pricing", Tags],
  ["/admin/courts", "Food courts", UtensilsCrossed],
  ["/admin/help", "Help requests", LifeBuoy],
  ["/admin/leads", "Demo requests", Inbox],
  ["/admin/visits", "Field visits", Footprints],
  ["/admin/marketing", "Marketing", Megaphone],
  ["/admin/testimonials", "Testimonials", Star],
  ["/admin/activity", "Activity log", History],
];

const BADGE = { "/admin/help": "help", "/admin/leads": "leads" };
// Open Help requests and new demo requests, checked every minute (and when the tab is opened again).
function useCounts(on) {
  const [c, setC] = useState({});
  useEffect(() => {
    if (!on) return;
    let stop = false;
    const load = async () => {
      try {
        const { data } = await supabaseBrowser().auth.getSession();
        const r = await fetch("/api/admin/counts", { headers: { Authorization: `Bearer ${data.session?.access_token || ""}` }, cache: "no-store" });
        if (r.ok && !stop) {
          const j = await r.json();
          setC(j);
          const n = (j.help || 0) + (j.leads || 0);
          document.title = document.title.replace(/^\(\d+\) /, "");
          if (n) document.title = `(${n}) ${document.title}`;
        }
      } catch {}
    };
    load();
    const t = setInterval(load, 60000);
    const vis = () => document.visibilityState === "visible" && load();
    document.addEventListener("visibilitychange", vis);
    window.addEventListener("pt-counts", load); // a page changed something (e.g. Mark solved)
    return () => { stop = true; clearInterval(t); document.removeEventListener("visibilitychange", vis); window.removeEventListener("pt-counts", load); };
  }, [on]);
  return c;
}

// Frame for every Paytoken team page: sidebar, top bar and the page title.
export default function AdminShell({ title, subtitle, actions, children }) {
  const user = useOwner();
  const path = usePathname();
  const [open, setOpen] = useState(false);
  const counts = useCounts(!!user);

  if (!user) return <div className="ad-root"><PaytokenLoader /></div>;
  return (
    <div className="ad-root">
      <aside className={`ad-side${open ? " open" : ""}`}>
        <div className="ad-brand">
          <div className="ad-brand-mark"><Logo variant="onDark" height={26} /><small>Team console</small></div>
          <button type="button" className="ad-icon-btn ad-only-mobile" aria-label="Close menu" onClick={() => setOpen(false)}><X size={18} /></button>
        </div>
        <nav aria-label="Team pages">
          {NAV.map(([href, label, Icon]) => (
            <Link key={href} href={href} className="ad-nav-item" aria-current={path === href ? "page" : undefined} onClick={() => setOpen(false)}>
              <Icon size={18} strokeWidth={1.8} /> {label}
              {BADGE[href] && counts[BADGE[href]] > 0 && <span className="ad-count" aria-label={`${counts[BADGE[href]]} new`}>{counts[BADGE[href]] > 99 ? "99+" : counts[BADGE[href]]}</span>}
            </Link>
          ))}
        </nav>
        <div className="ad-side-foot">
          <a href="/" target="_blank" rel="noreferrer" className="ad-nav-item"><ExternalLink size={18} strokeWidth={1.8} /> View website</a>
          <button type="button" className="ad-nav-item" onClick={() => supabaseBrowser().auth.signOut({ scope: "local" })}><LogOut size={18} strokeWidth={1.8} /> Sign out</button>
        </div>
      </aside>
      {open && <div className="ad-scrim" onClick={() => setOpen(false)} aria-hidden="true" />}
      <div className="ad-main">
        <header className="ad-top">
          <button type="button" className="ad-icon-btn ad-only-mobile" aria-label="Open menu" onClick={() => setOpen(true)}><Menu size={20} /></button>
          <div className="ad-top-title">
            <h1>{title}</h1>
            {subtitle && <p>{subtitle}</p>}
          </div>
          <div className="ad-top-actions">{actions}</div>
          <RenewalAlert />
          <div className="ad-user" title={user.email}>{(user.email || "?")[0].toUpperCase()}</div>
        </header>
        <main className="ad-content">{children}</main>
      </div>
    </div>
  );
}
