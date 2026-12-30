"use client";
import { createContext, useCallback, useContext, useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { LayoutDashboard, ClipboardList, Armchair, CalendarClock, BookOpen, BarChart3, QrCode, Users, Settings, LogOut, Menu, X, ExternalLink, Store, Lock, Languages, UserCheck, Tv, Package, ShoppingBag } from "lucide-react";
import Logo from "@/components/brand/Logo";
import ShopSwitcher from "@/components/owner/ShopSwitcher";
import AlertKeeper from "@/components/kot/AlertKeeper";
import { supabaseBrowser } from "@/lib/supabaseBrowser";
import { hasFeature } from "@/lib/features";
import { OWNER_TEXT, PAGES } from "@/lib/ownerText";
import { translate } from "@/lib/ownerTe";
import { useNavBadges } from "@/components/owner/useNavBadges";

const ICONS = { overview: LayoutDashboard, kot: ClipboardList, counter: ShoppingBag, tables: Armchair, reservations: CalendarClock, menu: BookOpen, report: BarChart3, qr: QrCode, staff: Users, settings: Settings, attendance: UserCheck, stock: Package };
import HelpButton from "@/components/HelpButton";
const LangCtx = createContext({ lang: "en", w: OWNER_TEXT.en });
export const useOwnerText = () => useContext(LangCtx);
// tr("English text", { values }) → Telugu when the owner picked తెలుగు (see lib/ownerTe.js), else the English.
// In the demo shop, saving shop settings is locked: "Could not save" becomes a clear "locked in the demo" note.
const DEMO_LOCKED = "🔒 Locked in the demo. In your own shop this saves.";
export function useTr() {
  const { lang, demo } = useContext(LangCtx);
  return useCallback((s, v) => translate(lang, demo && typeof s === "string" && s.startsWith("Could not save") ? DEMO_LOCKED : s, v), [lang, demo]);
}

// Red bar on every page while the shop's own Cashfree account is not taking payments.
function PayDownBanner({ shopId, base, lang }) {
  const [down, setDown] = useState(null);
  useEffect(() => {
    let stop = false;
    (async () => {
      try {
        const { data } = await supabaseBrowser().auth.getSession();
        const res = await fetch(`/api/shops/${shopId}/gateway`, { headers: { Authorization: `Bearer ${data.session?.access_token || ""}` } });
        const g = res.ok ? await res.json() : null;
        if (!stop) setDown(g?.connected && g.status === "down" ? g.issue || "cashfree" : null);
      } catch {}
    })();
    return () => { stop = true; };
  }, [shopId]);
  if (!down) return null;
  const why = { keys: "Cashfree did not accept your saved keys.", account: "Cashfree needs something from you (KYC or account check).", cashfree: "Cashfree is not responding right now." }[down] || "Cashfree is not responding right now.";
  return (
    <div className="own-paydown" role="alert">
      <span>⚠ {translate(lang, "Online payments are OFF.")} {translate(lang, why)} {translate(lang, "Customers are paying at the counter.")}</span>
      <Link href={`${base}/settings#online-payments`}>{translate(lang, "See what to do")}</Link>
    </div>
  );
}

// Frame for every shop page: sidebar with the pages this person's role can use, top bar with the page title.
export default function OwnerShell({ shop, page, actions, status = null, children }) {
  const path = usePathname();
  const [open, setOpen] = useState(false);
  const [lang, setLang] = useState("en");
  useEffect(() => { try { const v = localStorage.getItem("pt_owner_lang"); setLang(v === "te" || v === "hi" ? v : "en"); } catch {} }, []);
  const switchLang = (next) => {
    setLang(next);
    try { localStorage.setItem("pt_owner_lang", next); } catch {}
  };
  const w = OWNER_TEXT[lang];
  const role = shop.role || "owner";
  const base = `/dashboard/${shop.id}`;
  const nav = PAGES.filter(([, , roles, feature]) => roles.includes(role) && (!feature || role === "owner" || hasFeature(shop, feature)));
  const badges = useNavBadges(shop.is_demo ? null : shop, nav.map(([key]) => key));
  const anyBadge = Object.values(badges).some((n) => n > 0);

  return (
    <LangCtx.Provider value={{ lang, w, demo: !!shop.is_demo }}>
      <div className="ad-root own">
        {!shop.is_demo && <AlertKeeper shopId={shop.id} />}
        <aside className={`ad-side${open ? " open" : ""}`}>
          <div className="ad-brand">
            <div className="ad-brand-mark"><Logo variant="onDark" height={26} /><ShopSwitcher shop={shop} page={page} label={translate(lang, "Switch shop")} /></div>
            <button type="button" className="ad-icon-btn ad-only-mobile" aria-label="Close menu" onClick={() => setOpen(false)}><X size={18} /></button>
          </div>
          <nav aria-label="Shop pages">
            {nav.map(([key, suffix, , feature]) => {
              const Icon = ICONS[key];
              const href = `${base}${suffix}`;
              const locked = feature && !hasFeature(shop, feature);
              return (
                <Link key={key} href={href} className="ad-nav-item" aria-current={path === href ? "page" : undefined} onClick={() => setOpen(false)}>
                  <Icon size={18} strokeWidth={1.8} /> {w.nav[key]}
                  {locked && <span className="own-lock"><Lock size={12} /> {w.locked}</span>}
                  {!locked && badges[key] > 0 && <span className="nav-badge" aria-label={`${badges[key]} ${translate(lang, "waiting")}`}>{badges[key] > 99 ? "99+" : badges[key]}</span>}
                </Link>
              );
            })}
          </nav>
          <div className="ad-side-foot">
            <label className="ad-nav-item own-lang"><Languages size={18} strokeWidth={1.8} aria-hidden="true" />
              <select value={lang} onChange={(e) => switchLang(e.target.value)} aria-label={w.language}>
                <option value="en">English</option><option value="te">తెలుగు</option><option value="hi">हिंदी</option>
              </select>
            </label>
            <a href={`/s/${shop.id}`} target="_blank" rel="noreferrer" className="ad-nav-item"><ExternalLink size={18} strokeWidth={1.8} /> {w.customerMenu}</a>
            <a href={`/board/${shop.id}`} target="_blank" rel="noreferrer" className="ad-nav-item"><Tv size={18} strokeWidth={1.8} /> {w.nowServing}</a>
            <Link href="/dashboard" className="ad-nav-item"><Store size={18} strokeWidth={1.8} /> {w.myShops}</Link>
            <button type="button" className="ad-nav-item" onClick={() => supabaseBrowser().auth.signOut({ scope: "local" })}><LogOut size={18} strokeWidth={1.8} /> {w.signOut}</button>
          </div>
        </aside>
        {open && <div className="ad-scrim" onClick={() => setOpen(false)} aria-hidden="true" />}
        <div className="ad-main">
          <header className="ad-top no-print">
            <button type="button" className="ad-icon-btn ad-only-mobile nav-menu-btn" aria-label="Open menu" onClick={() => setOpen(true)}><Menu size={20} />{anyBadge && <span className="nav-dot" aria-hidden="true" />}</button>
            <div className="ad-top-title">
              <h1>{w.nav[page] || shop.name}</h1>
              {w.sub[page] && <p>{w.sub[page]}</p>}
            </div>
            {status && <div className="ad-top-status">{status}</div>}
            <div className="ad-top-actions">{actions}</div>
            <HelpButton who="owner" shopId={shop.id} lang={lang} className="own-help" />
            <span className="own-role">{w.roles[role] || role}</span>
          </header>
          <main className="ad-content">
            {["owner", "manager"].includes(role) && shop.payment_mode === "cashfree" && <PayDownBanner shopId={shop.id} base={base} lang={lang} />}
            {children}
          </main>
        </div>
      </div>
    </LangCtx.Provider>
  );
}
