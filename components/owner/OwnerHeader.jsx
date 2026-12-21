"use client";
import HelpButton from "@/components/HelpButton";
import Logo from "@/components/brand/Logo";
import Link from "next/link";
import { supabaseBrowser } from "@/lib/supabaseBrowser";

export default function OwnerHeader({ email }) {
  return (
    <header className="band no-print">
      <div className="wrap row" style={{ justifyContent: "space-between", padding: "12px 16px" }}>
        <Link href="/dashboard" aria-label="Paytoken dashboard" style={{ textDecoration: "none" }}><Logo height={28} /></Link>
        <div className="row" style={{ gap: 10 }}>
          <span style={{ fontSize: 14, opacity: 0.85 }}>{String(email || "").endsWith("@staff.paytoken.app") ? `📱 ${String(email).split("@")[0]}` : email}</span>
          <HelpButton who="owner" />
          <button className="btn-soft" onClick={() => supabaseBrowser().auth.signOut({ scope: "local" })}>Sign out</button>
        </div>
      </div>
    </header>
  );
}
