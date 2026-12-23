import PageShell from "@/components/site/PageShell";

// Shared layout for Privacy, Terms, Refunds and Contact pages.
export default function LegalPage({ title, updated, children, noContact = false }) {
  return (
    <PageShell noContact={noContact}>
      <div className="wrap mk-legal">
        <h1>{title}</h1>
        {updated && <p className="muted">Last updated: {updated}</p>}
        {children}
      </div>
    </PageShell>
  );
}
