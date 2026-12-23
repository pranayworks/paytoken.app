import SiteHeader from "./SiteHeader";
import SiteFooter from "@/components/marketing/SiteFooter";
import FloatingCta from "@/components/marketing/FloatingCta";

// Common frame for every website page: menu bar, optional page title band, footer, help buttons.
export default function PageShell({ title, sub, children, noContact = false }) {
  return (
    <>
      <SiteHeader />
      {title && (
        <section className="page-hero">
          <div className="wrap">
            <h1>{title}</h1>
            {sub && <p>{sub}</p>}
          </div>
        </section>
      )}
      <main>{children}</main>
      <SiteFooter noContact={noContact} />
      {!noContact && <FloatingCta />}
    </>
  );
}
