import Link from "next/link";
import Logo from "@/components/brand/Logo";

export const metadata = { title: "Page not found · Paytoken" };

// Any link that leads nowhere (an old QR, a typo, a removed shop) lands here instead of a bare 404.
export default function NotFound() {
  return (
    <main className="wrap" style={{ maxWidth: 520, padding: "64px 16px", textAlign: "center", display: "grid", gap: 16, justifyItems: "center" }}>
      <Logo variant="onLight" height={40} />
      <h1 style={{ fontSize: 28, margin: "8px 0 0" }}>This page isn&apos;t here</h1>
      <p className="muted" style={{ margin: 0 }}>The link may be old or mistyped. If you scanned a shop&apos;s QR, please ask the shop for their latest QR.</p>
      <div className="row" style={{ gap: 10, justifyContent: "center" }}>
        <Link href="/" className="btn btn-red">Go to Paytoken home</Link>
        <Link href="/login" className="btn">Shop login</Link>
      </div>
    </main>
  );
}
