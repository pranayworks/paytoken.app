"use client";
import Logo from "@/components/brand/Logo";
import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";

const LINKS = [
  ["/features", "Features"],
  ["/why-paytoken", "Why Paytoken"],
  ["/pricing", "Pricing"],
  ["/roadmap", "Roadmap"],
  ["/about", "About"],
];

// Website menu bar: links to each page, and a phone menu.
export default function SiteHeader() {
  const path = usePathname();
  const [menu, setMenu] = useState(false);

  useEffect(() => { setMenu(false); }, [path]);
  useEffect(() => {
    const esc = (e) => { if (e.key === "Escape") setMenu(false); };
    document.addEventListener("keydown", esc);
    return () => document.removeEventListener("keydown", esc);
  }, []);

  return (
    <header className="mk-nav">
      <div className="wrap">
        <Link href="/" className="mk-logo" aria-label="Paytoken home"><Logo height={30} title="Paytoken" /></Link>
        <nav aria-label="Main" className="nav-desktop">
          {LINKS.map(([href, label]) => <Link key={href} href={href} aria-current={path === href ? "page" : undefined}>{label}</Link>)}
        </nav>
        <div className="row" style={{ gap: 8 }}>
          <Link href="/dashboard" className="btn nav-login" style={{ minHeight: 40, color: "#fff" }}>Shop login</Link>
          <a href="/#demo" className="btn btn-tur" style={{ minHeight: 40 }}>Free demo</a>
          <button type="button" className="nav-burger" aria-label="Menu" aria-expanded={menu} onClick={() => setMenu((v) => !v)}>{menu ? "✕" : "☰"}</button>
        </div>
      </div>
      {menu && (
        <nav aria-label="Main" className="nav-mobile">
          {LINKS.map(([href, label]) => <Link key={href} href={href} aria-current={path === href ? "page" : undefined}>{label}</Link>)}
          <Link href="/#live-demo">Live demo</Link>
          <Link href="/demo">Owner app demo</Link>
          <Link href="/refer">Refer a shop</Link>
          <Link href="/contact">Contact</Link>
          <Link href="/dashboard">Shop login</Link>
        </nav>
      )}
    </header>
  );
}
