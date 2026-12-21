import LegalPage from "@/components/marketing/LegalPage";
import { COMPANY, whatsappSalesLink } from "@/lib/site";
import HelpButton from "@/components/HelpButton";

export const metadata = { title: "Contact · Paytoken" };

export default function Contact() {
  const wa = whatsappSalesLink("Hi Paytoken! I have a question.");
  return (
    <LegalPage title="Contact us">
      <p>We're a small team in {COMPANY.city}. Talk to us in Telugu or English.</p>
      <div className="grid" style={{ margin: "18px 0" }}>
        {wa && <a className="card" href={wa} target="_blank" rel="noreferrer" style={{ textDecoration: "none" }}><strong>💬 WhatsApp</strong><br /><span className="muted">Fastest reply</span></a>}
        {COMPANY.phone && <a className="card" href={`tel:${COMPANY.phone}`} style={{ textDecoration: "none" }}><strong>📞 Call</strong><br /><span className="muted">{COMPANY.phone}</span></a>}
        {COMPANY.email && <a className="card" href={`mailto:${COMPANY.email}`} style={{ textDecoration: "none" }}><strong>✉️ Email</strong><br /><span className="muted">{COMPANY.email}</span></a>}
        <a className="card" href="/#demo" style={{ textDecoration: "none" }}><strong>📅 Book a free demo</strong><br /><span className="muted">We'll visit your shop</span></a>
      </div>
      <h2>Report a problem</h2>
      <p>Shop owners, staff and customers: tell us what went wrong and we&apos;ll get back to you.</p>
      <p><HelpButton label="Send us your problem" /></p>
      <h2>Business details</h2>
      <p>{COMPANY.name}<br />{COMPANY.address && <>{COMPANY.address}<br /></>}{COMPANY.city}, India</p>
      <p className="muted">Customers with an order problem: please speak to the shop counter first, with your token number.</p>
    </LegalPage>
  );
}
