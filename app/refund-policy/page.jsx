import LegalPage from "@/components/marketing/LegalPage";
import GrievanceContact from "@/components/marketing/GrievanceContact";
import { LEGAL_UPDATED } from "@/lib/site";

export const metadata = { title: "Cancellation & refund policy · Paytoken" };

export default function Refunds() {
  return (
    <LegalPage title="Cancellation & refund policy" updated={LEGAL_UPDATED}>
      <h2>1. Orders at a shop (customers)</h2>
      <ul>
        <li><strong>Payment made but no token shown:</strong> please do not pay again. The order page keeps checking the payment and shows the token as soon as it is confirmed. If it does not appear, show the order code displayed on the page to the shop staff, who can verify the payment instantly.</li>
        <li><strong>Money deducted but the payment failed:</strong> your bank or UPI app returns it automatically, usually within 5–7 working days.</li>
        <li><strong>Item unavailable after payment:</strong> the shop refunds the unavailable item(s), or the whole order if nothing can be served. Online payments are refunded to the original UPI account, card or bank account, normally within 3–5 working days of the refund being initiated (subject to your bank). Cash payments are refunded in cash at the shop.</li>
        <li><strong>Wrong or missing item:</strong> please inform the shop staff before leaving, with your token number. The shop will replace the item or refund it.</li>
        <li><strong>Cancellation by the customer:</strong> an order may be cancelled from the order page within 1 minute of payment, provided the shop has not marked it ready. Online payments for such orders are refunded in full automatically. After that, please request cancellation from the shop staff; items already prepared or handed over cannot be cancelled.</li>
        <li><strong>Cash orders:</strong> nothing is charged until you pay at the shop. An unpaid cash order is cancelled automatically if it is not collected within 30 minutes (or 30 minutes after the chosen pickup time). A device with repeated uncollected cash orders may be asked to pay online.</li>
        <li>The shop decides refunds for its food and drinks. If a shop doesn&apos;t respond, contact us with the shop name, token number, date and payment reference, and we&apos;ll follow it up.</li>
      </ul>

      <h2>2. Paytoken plans (shop owners)</h2>
      <ul>
        <li>Plans are paid in advance for the period shown on your invoice.</li>
        <li>You can cancel any time. Your plan stays active until the end of the period you paid for, and isn&apos;t renewed after that.</li>
        <li>We don&apos;t refund unused days of a period that has started, except where your written agreement with us says otherwise.</li>
        <li>If Paytoken was unavailable for a long time because of a problem on our side, tell us: we&apos;ll extend your plan or refund the affected days.</li>
        <li>Payment taken twice by mistake is always refunded in full, within 7 working days.</li>
      </ul>

      <h2>3. Need help?</h2>
      <p>Contact us from the <a href="/contact">contact page</a>, or write to our Grievance Officer:</p>
      <GrievanceContact />
    </LegalPage>
  );
}
