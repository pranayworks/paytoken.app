import PageShell from "@/components/site/PageShell";
import NextSteps from "@/components/site/NextSteps";
import { whatsappSalesLink } from "@/lib/site";

export const metadata = { title: "Roadmap & what's new · Paytoken", description: "What Paytoken does today, what we're building next, and every update we ship." };

// Only real, shipped updates go here, newest first.
const UPDATES = [
  { date: "23 Dec 2026", items: [
    "One-tap ordering: \"Pay ₹24\" straight from the cart bar, and \"Same as last time\" in one tap",
    "Menu stays visible when the shop is closed (order when it opens)",
    "Owners: add many menu items at once, co-owner logins, refunds and rewards for regulars",
    "Staff: lunch breaks on attendance, sold-out list for every staff role",
  ] },
  { date: "22 Dec 2026", items: [
    "\"Alert me when ready\": your phone rings even with the screen locked",
    "\"Now serving\" TV screen, \"Make now\" rush-hour list, and download your bill",
    "Cancel within 1 minute, and a clear \"don't pay again\" screen if payment is slow",
    "Cash safety: alerts when the cash drawer is short, and auto-cancel of unpaid cash orders",
  ] },
  { date: "14 Dec 2026", items: [
    "Shop hours: outside your hours, customers see \"Closed, opens at 6:00 am\"",
    "One-tap \"Sold out\" from the menu or the KOT screen",
    "Menu search, and \"good for right now\" suggestions by time of day",
    "Owner photos and star ratings in reviews",
  ] },
  { date: "13 Dec 2026", items: [
    "\"Ready in about 3 min\" wait timer for customers",
    "Daily sales summary on WhatsApp for owners",
    "Live demo shop you can try from this website",
    "Refer a shop",
  ] },
  { date: "Launch", items: [
    "Pay-first QR ordering with tokens, live KOT screen and slip printing",
    "Loud new-order alert, ready buzz, Telugu menu, tea customisation",
    "Sales report, Google review requests, WhatsApp menu sharing",
    "Scam protection and rush-hour stress tests",
  ] },
];

const NEXT_IDEAS = ["Combo deals (Tea + Samosa ₹25)", "Counter orders for walk-in customers", "Monthly report card on WhatsApp", "Free web page for your shop", "Happy-hour prices", "Expense tracking (milk, sugar, gas)"];

export default function RoadmapPage() {
  const wa = whatsappSalesLink("Hi Paytoken! A feature I'd love for my shop: ");
  return (
    <PageShell title="Roadmap & what's new" sub="Every update we ship, and the ideas we're working on. Shop owners shape this list.">
      <section className="mk-sec">
        <div className="wrap">
          <h2>Ideas we&apos;re exploring</h2>
          <p className="sub">Tell us which one you want first. The most-asked gets built first.</p>
          <div className="row">{NEXT_IDEAS.map((i) => <span key={i} className="chip" style={{ display: "inline-flex", alignItems: "center" }}>💡 {i}</span>)}</div>
          {wa && <div className="mk-cta"><a href={wa} target="_blank" rel="noreferrer" className="btn" style={{ background: "#25d366", color: "#08321a" }}>💬 Suggest a feature on WhatsApp</a></div>}
        </div>
      </section>

      <section className="mk-sec mk-alt">
        <div className="wrap" style={{ maxWidth: 820 }}>
          <h2>What&apos;s new</h2>
          <p className="sub">Every update, newest first. Your shop gets them automatically, with nothing to install.</p>
          <ol className="timeline">
            {UPDATES.map((u) => (
              <li key={u.date}>
                <div className="tl-date">{u.date}</div>
                <ul>{u.items.map((i) => <li key={i}>{i}</li>)}</ul>
              </li>
            ))}
          </ol>
        </div>
      </section>
      <NextSteps hide={["/roadmap"]} />
    </PageShell>
  );
}
