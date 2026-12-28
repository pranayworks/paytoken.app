import PageShell from "@/components/site/PageShell";
import DemoStart from "@/components/site/DemoStart";

export const metadata = {
  title: "Demo dashboard · Paytoken",
  description: "Open a full Paytoken shop dashboard with sample data: live orders, sales report, staff, stock and more. No sign-up.",
};

const SEE = [
  ["📋", "Live orders (KOT)", "Paid orders come in with token numbers. Tap Ready and Handed over."],
  ["🛍️", "Take order", "Staff take an order and show a payment QR, for customers who can't scan."],
  ["📊", "Sales report", "Today, this week, best items, busiest hours, cash vs UPI."],
  ["🍵", "Menu and stock", "Change a price, mark sold out, set today's stock."],
  ["👥", "Staff", "Who came on time, who served how many orders."],
  ["🪑", "Tables", "Dine-in tables with a running bill."],
];

export default function DemoPage() {
  return (
    <PageShell title="See the shop owner's app" sub="A full Paytoken dashboard with sample data. Show it to your family and partners. No sign-up, nothing to pay.">
      <section className="mk-sec">
        <div className="wrap" style={{ display: "grid", gap: 20, maxWidth: 820 }}>
          <DemoStart />
          <div className="demo-see">
            {SEE.map(([icon, title, text]) => (
              <div key={title} className="card">
                <div style={{ fontSize: 28 }} aria-hidden="true">{icon}</div>
                <h3 style={{ margin: "6px 0 4px", fontSize: 17 }}>{title}</h3>
                <p className="muted" style={{ margin: 0, fontSize: 15 }}>{text}</p>
              </div>
            ))}
          </div>
          <p className="muted" style={{ margin: 0, fontSize: 14 }}>
            This is a sample shop, not a real one. Payments are pretend, and the sample data starts fresh every few hours.
            Shop settings, payments, staff logins and posters are locked in the demo; in your own shop they all work.
          </p>
        </div>
      </section>
    </PageShell>
  );
}
