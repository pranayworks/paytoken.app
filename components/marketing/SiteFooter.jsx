import Logo from "@/components/brand/Logo";
import HelpButton from "@/components/HelpButton";
import Link from "next/link";
import { COMPANY, whatsappSalesLink } from "@/lib/site";

// Full website footer: contact, links, legal pages.
export default function SiteFooter({ noContact = false }) {
  const wa = whatsappSalesLink("Hi Paytoken! I have a question.");
  return (
    <footer className="mk-foot">
      <div className="wrap mk-foot-grid">
        <div>
          <Logo variant="onDark" height={30} />
          <p style={{ margin: "10px 0 0", opacity: 0.85 }}>Pay first. Collect with a token. No more khata.</p>
          <p style={{ margin: "10px 0 0", opacity: 0.85 }}>📍 {COMPANY.address ? `${COMPANY.address}, ` : ""}{COMPANY.city}</p>
        </div>
        <nav aria-label="Product">
          <strong>Product</strong>
          <Link href="/features">Features</Link>
          <Link href="/why-paytoken">Why Paytoken</Link>
          <Link href="/pricing">Pricing</Link>
          <Link href="/pricing#calculator">Khata calculator</Link>
          <Link href="/roadmap">Roadmap &amp; what&apos;s new</Link>
          <Link href="/#live-demo">Live demo</Link>
        </nav>
        <nav aria-label="Company">
          <strong>Company</strong>
          <Link href="/about">About us</Link>
          <HelpButton variant="link" label="Report a problem" />
          <Link href="/refer">Refer a shop</Link>
          <Link href="/#demo">Book a free demo</Link>
          <Link href="/dashboard">Shop login</Link>
        </nav>
        {!noContact && <nav aria-label="Contact">
          <strong>Talk to us</strong>
          {COMPANY.phone && <a href={`tel:${COMPANY.phone}`}>📞 {COMPANY.phone}</a>}
          {COMPANY.email && <a href={`mailto:${COMPANY.email}`}>✉️ {COMPANY.email}</a>}
          {wa && <a href={wa} target="_blank" rel="noreferrer">💬 WhatsApp</a>}
          {COMPANY.instagram && <a href={COMPANY.instagram} target="_blank" rel="noreferrer"><svg aria-hidden="true" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" style={{ verticalAlign: "-2px", marginRight: 6 }}><rect x="3" y="3" width="18" height="18" rx="5" /><circle cx="12" cy="12" r="4" /><circle cx="17.5" cy="6.5" r="1" fill="currentColor" /></svg>Instagram</a>}
          {COMPANY.youtube && <a href={COMPANY.youtube} target="_blank" rel="noreferrer">▶️ YouTube</a>}
        </nav>}
      </div>
      <div className="wrap mk-foot-legal">
        <span>© {new Date().getFullYear()} {COMPANY.name}. All rights reserved.</span>
        <Link href="/privacy">Privacy</Link>
        <Link href="/terms">Terms</Link>
        <Link href="/refund-policy">Cancellation &amp; refunds</Link>
        <Link href="/contact">Contact us</Link>
      </div>
    </footer>
  );
}
