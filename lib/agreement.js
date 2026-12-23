// The Paytoken shop service agreement that owners accept on first login.
// Change AGREEMENT_VERSION whenever the text changes: every owner is then asked to accept again.
import { COMPANY } from "@/lib/site";

export const AGREEMENT_VERSION = "2026-12-23";

const rupee = (n) => `₹${Number(n).toLocaleString("en-IN")}`;

// What this shop agreed to pay, in words (saved with the acceptance as proof).
export function planSummary(shop = {}) {
  const cycle = shop.billing_cycle === "yearly" ? "year" : "month";
  if (!shop.plan_name && !shop.plan_amount) return "As agreed with Paytoken";
  const fee = shop.plan_amount ? `${rupee(shop.plan_amount)} per ${cycle}` : "fee as agreed with Paytoken";
  return `${shop.plan_name || "Paytoken plan"} · ${fee}`;
}

// Sections of the agreement. `shop` fills in the plan and payout share; leave it out for the blank version.
export function agreementSections(shop) {
  const who = [COMPANY.name, COMPANY.address, COMPANY.city].filter(Boolean).join(", ");
  const support = COMPANY.phone ? ` at ${COMPANY.phone}` : "";
  return [
    { title: "1. Parties and purpose", paras: [
      `This agreement is between ${who} ("Paytoken", "we") and ${shop?.name ? `${shop.name} ("the Shop", "you")` : 'the shop ("the Shop", "you")'}. It sets out how the Shop uses Paytoken's QR ordering, pay-first tokens and sales tools, what the Shop pays, and what each side is responsible for.`,
      "It works together with Paytoken's Terms, Privacy Policy and Refund Policy on our website. If they conflict, this agreement wins for the Shop.",
    ] },
    { title: "2. The service", items: [
      "A digital menu that customers open by scanning the Shop's QR code, in English, Telugu and Hindi.",
      "Pay-first ordering: a token is issued only after the order is paid online or marked as cash received at the counter.",
      "A counter screen, kitchen order alerts, a sales dashboard and daily summaries.",
      "A printed QR poster, setup help, staff training and ongoing support.",
    ], paras: ["Features depend on the Shop's plan. We may improve features, but won't remove a core feature of the Shop's plan during a paid period without notice."] },
    { title: "3. Plan, fees and renewal", items: [
      `Plan: ${shop ? planSummary(shop) : "as chosen with Paytoken"}. Paytoken takes no commission on the Shop's sales.`,
      "The first fee is due before going live; later fees on the renewal date shown in the dashboard.",
      "Pay by UPI AutoPay (optional: approve once in your UPI app, your bank notifies you before each charge, cancel any time from the app), or by UPI, bank transfer or cash against an invoice.",
      "We send a reminder before each renewal. If a fee is unpaid 7 days after its due date, we may pause QR ordering until it is paid. Menu, data and settings are kept.",
      "We give at least 30 days' notice before changing the fee. A yearly plan keeps its price until its period ends.",
    ] },
    { title: "4. Customer payments and money flow", items: [
      "Customer money belongs to the Shop. Paytoken does not hold or keep it.",
      "Online payments go into the Shop's own Cashfree Payments account, and Cashfree settles them to the Shop's bank. Paytoken takes no cut.",
      "Online payments start after the Shop connects its verified Cashfree account in Settings. Until then the Shop uses cash or test mode.",
      "For cash orders, staff mark cash as received before the order is handed over. The Shop is responsible for cash collected.",
      "The Shop decides refunds to its customers; we help trace any payment. The Shop's Cashfree keys are stored encrypted and used only to create its customers' payments.",
    ] },
    { title: "5. The Shop's responsibilities", items: [
      "Keep menu items, prices and hours up to date, and mark sold-out items unavailable.",
      "Give true details for the Shop, owner and bank account, and keep the owner login private.",
      "Display the QR poster, serve orders by token number, and provide internet at the counter.",
      "Follow food safety, tax and trade laws, and not use Paytoken for anything illegal or to collect money for another business.",
      "Never sell tobacco products to anyone under 18 or within 100 yards of an educational institution (COTPA, 2003), display the statutory warning board, check the customer's age in person before handing over any age-restricted product, and never list e-cigarettes, prescription medicines, or alcohol without the required licence. All such sales are at the Shop's own risk.",
      "Indemnify Paytoken against any claim, fine, penalty or prosecution arising from the Shop's sale or listing of age-restricted or regulated products, including any sale to a minor.",
    ] },
    { title: "6. Paytoken's responsibilities", items: [
      "Set up the menu, QR code and poster, and train staff.",
      `Keep the service running, fix problems as quickly as reasonably possible, and support you by phone or WhatsApp${support}, 9 AM to 9 PM.`,
      "Give advance notice of planned maintenance where possible, and send an invoice for every fee paid.",
    ] },
    { title: "7. Data and privacy", items: [
      "The Shop's sales data belongs to the Shop. We use it only to run and improve Paytoken, under our Privacy Policy.",
      "Customer phone numbers are used only for order and payment updates, never sold.",
      "We don't share the Shop's data with other businesses, except our payment partner and providers needed to run Paytoken. The Shop can ask for an export at any time.",
    ] },
    { title: "8. Pausing, cancelling and ending", items: [
      "Either side can end this agreement with 15 days' notice by WhatsApp or email. Monthly plans have no lock-in.",
      "Yearly plans: unused full months are refunded only as our Refund Policy says. Setup fees are not refundable once setup is done.",
      "We may suspend the service at once for fraud or illegal use.",
      "After ending, QR ordering stops and AutoPay is cancelled. Customer money already being settled is still paid to the Shop.",
    ] },
    { title: "9. Liability and disputes", items: [
      "Our total liability is limited to the plan fees the Shop paid in the 3 months before the problem.",
      "We aren't responsible for internet or power failures at the Shop, outages at banks, UPI apps or the payment partner, or wrong details given by the Shop.",
      "We'll first try to settle any disagreement by talking within 15 days. Indian law applies; courts in Hyderabad, Telangana have jurisdiction.",
    ] },
  ];
}
