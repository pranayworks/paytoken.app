import LegalPage from "@/components/marketing/LegalPage";
import GrievanceContact from "@/components/marketing/GrievanceContact";
import { COMPANY, LEGAL_UPDATED } from "@/lib/site";

export const metadata = { title: "Terms of service · Paytoken" };

export default function Terms() {
  const city = COMPANY.city.split(",")[0];
  return (
    <LegalPage title="Terms of service" updated={LEGAL_UPDATED}>
      <p>
        These Terms of Service (&quot;Terms&quot;) constitute a binding agreement between {COMPANY.name} (&quot;Paytoken&quot;, &quot;we&quot;, &quot;us&quot;) and anyone who uses the
        Paytoken website, a shop&apos;s ordering page, or the shop dashboard (&quot;you&quot;). By accessing or using Paytoken you accept these Terms
        and our <a href="/privacy">Privacy Policy</a>. If you do not accept them, you must not use the service.
      </p>

      <h2>1. What Paytoken is</h2>
      <p>
        Paytoken is software that lets a shop show its menu by QR code, take orders and payments, give customers a token number, and run its
        counter. <strong>Paytoken is not the seller.</strong> The shop sells the food and drinks, sets the prices and is responsible for them.
        Online payments are processed by our payment partner, Cashfree Payments, a payment aggregator authorised by the Reserve Bank of India.
      </p>

      <h2>2. For customers</h2>
      <ul>
        <li><strong>Your order is with the shop.</strong> The shop decides the menu, prices and availability, and is responsible for the quality, safety and hygiene of what it serves.</li>
        <li><strong>Paying online (UPI):</strong> your order is confirmed and you get a token only after the payment succeeds.</li>
        <li><strong>Paying cash at the counter</strong> (where the shop allows it): you get a token straight away, but the shop hands over your order only after you pay at the counter. A shop may cancel a cash order that isn&apos;t paid for, and may limit how many unpaid cash orders one phone can place.</li>
        <li><strong>Your token</strong> is valid only at that shop, on that day, and only once. Show the live token screen at the counter. A screenshot, an old token or someone else&apos;s token isn&apos;t valid.</li>
        <li>Prices shown include what the shop charges. Any taxes are the shop&apos;s responsibility.</li>
        <li>For a wrong, missing or unavailable item, please inform the shop staff first. An order may be cancelled from the order page within 1 minute of payment, until it is marked ready. See our <a href="/refund-policy">Cancellation &amp; Refund Policy</a>.</li>
        <li><strong>Rewards</strong> (where a shop offers them) are counted by mobile number, are offered by the shop, have no cash value and may be changed or withdrawn by the shop.</li>
        <li>Don&apos;t misuse the service: no fake orders, no copying or editing tokens, no trying to change prices or get around payment. We may block devices that do this, and fraud may be reported to the police.</li>
      </ul>

      <h2>3. For shop owners</h2>
      <ul>
        <li><strong>Who can sign up:</strong> adults (18+) running a genuine business in India. The details you give us must be true and kept up to date.</li>
        <li><strong>Your responsibilities:</strong> your menu, prices, stock, food quality and safety; your licences (including your FSSAI food licence and any local trade licence); taxes on your sales; and serving customers who have paid.</li>
        <li><strong>Restricted items:</strong> the shop is solely responsible for complying with all laws on the sale of tobacco products, cigarettes, alcohol, medicines and other regulated items, including age limits (such as under the COTPA Act, 2003). Paytoken lets the shop mark any item as &quot;buy at counter&quot; so that it can only be bought in person.</li>
        <li><strong>Refunds to your customers</strong> for wrong, missing or unavailable items are your responsibility. Paytoken and the payment partner help you process them.</li>
        <li><strong>Your account:</strong> keep your password safe and don&apos;t share your login outside your shop. Actions taken from your account are treated as yours. Tell us immediately if you think someone else has used it.</li>
        <li><strong>Customer payments and payouts:</strong> online payments go into your shop&apos;s own Cashfree account, which you connect in Settings after Cashfree verifies your business. Cashfree sends the money to your bank on its settlement schedule. Payment partner fees and timelines apply. Paytoken does not hold your customers&apos; money.</li>
        <li><strong>Your data:</strong> your menu, orders and reports belong to you. You can ask us for a copy at any time.</li>
        <li><strong>Treat customers&apos; data with care:</strong> use what you see (orders, feedback) only to serve your customers, as our privacy policy describes.</li>
      </ul>

      <h2>4. Plans, payment and renewal (shop owners)</h2>
      <ul>
        <li>Your plan, price and any setup charges are agreed with you before you start, and shown in your dashboard.</li>
        <li>Plans are paid in advance. We send you an invoice for every payment and remind you a few days before your plan ends.</li>
        <li>If a plan isn&apos;t renewed, we may pause QR ordering for your shop after the end date. Your data is kept, and ordering restarts as soon as you renew.</li>
        <li>We may change our prices for future periods with at least 30 days&apos; notice. The price you have already paid for doesn&apos;t change.</li>
        <li>Cancellation and refunds of plan fees are described in our <a href="/refund-policy">refund policy</a>, unless your written agreement with us says otherwise.</li>
      </ul>

      <h2>5. Age-restricted and regulated products</h2>
      <p>This section applies to tobacco products (including cigarettes, bidis, gutkha and pan masala containing tobacco), alcohol, medicines and any other product whose sale is restricted by law.</p>
      <ul>
        <li><strong>Sale to minors is prohibited.</strong> Under Section 6 of the Cigarettes and Other Tobacco Products Act, 2003 (COTPA), tobacco products must not be sold to any person under 18 years of age, or within 100 yards of any educational institution. Shops must display the statutory board stating that sale of tobacco products to a person under 18 is a punishable offence.</li>
        <li><strong>Prohibited products.</strong> Electronic cigarettes and similar devices are banned under the Prohibition of Electronic Cigarettes Act, 2019 and must not be listed or sold through Paytoken. Alcohol may be listed only where the shop holds a valid licence under the applicable State excise law and that law permits it; medicines only by a licensed seller under the Drugs and Cosmetics Act, 1940, and never prescription-only medicines.</li>
        <li><strong>The shop is solely responsible.</strong> Paytoken is only a technology platform for menus, orders and payments. It does not sell these products, does not verify the age or identity of customers, and does not check the shop&apos;s licences. The shop is solely and entirely responsible for checking the customer&apos;s age (asking for proof of age where in doubt), for refusing sale to anyone under the legal age, and for complying with every law, licence condition and local rule that applies. Any sale of such products through or at the shop is made at the shop&apos;s own risk.</li>
        <li><strong>Hand over in person only.</strong> Age-restricted products must be handed over only in person at the shop, after the age check. A paid order does not oblige the shop to sell to an underage customer; in that case the shop must refuse and refund that item.</li>
        <li><strong>Customers.</strong> By ordering an age-restricted product, the customer confirms that they are of the legal age for it. The shop may ask for proof of age and may refuse the sale.</li>
        <li><strong>Indemnity.</strong> The shop agrees to indemnify and hold harmless Paytoken, its owners and staff against any claim, fine, penalty, prosecution, loss or cost arising from the shop&apos;s sale or listing of age-restricted or regulated products, including any sale to a minor.</li>
        <li><strong>Our rights.</strong> Paytoken may, without notice, hide or remove any such item, report suspected unlawful sales to the authorities where required by law, and suspend or close the account of a shop that breaks these rules.</li>
      </ul>

      <h2>6. Acceptable use</h2>
      <p>
        Nobody may use Paytoken to break the law, cheat customers, upload false or offensive content, attack or overload our systems, try to
        access other shops&apos; data, or copy our software. We may suspend or close an account that does this, after a warning where possible.
      </p>

      <h2>7. Our service</h2>
      <ul>
        <li>We take reasonable care to keep Paytoken available, but interruptions caused by internet, telecom, bank or payment-partner outages may occur. Shops should keep an alternative means of taking orders at the counter.</li>
        <li>We may improve or change features. If a change removes something important you pay for, we&apos;ll tell you in advance.</li>
        <li>The Paytoken name, logo and software belong to us. Shops get permission to use them only to run their shop with Paytoken.</li>
      </ul>

      <h2>8. Limits of our responsibility</h2>
      <ul>
        <li>We are not responsible for the food, drinks or service a shop provides, or for disputes between a shop and its customers, though we will try to help.</li>
        <li>We are not responsible for losses caused by things outside our control, such as internet or power cuts, bank or UPI outages, or problems at the payment partner.</li>
        <li>As far as the law allows, our total liability to a shop for any claim is limited to the plan fees that shop paid us in the 3 months before the claim, and to a customer, the amount of the order concerned. Nothing here limits liability that the law doesn&apos;t allow us to limit.</li>
      </ul>

      <h2>9. Ending the service</h2>
      <p>
        A shop owner can stop using Paytoken at any time by telling us. We may suspend or end an account for non-payment, misuse or breaking
        these terms. When an account ends, we keep records only as our <a href="/privacy">privacy policy</a> describes.
      </p>

      <h2>10. Changes to these terms</h2>
      <p>We may update these terms. The date at the top shows the latest version. For important changes, shop owners will be told before they apply. Continuing to use Paytoken after that means you accept the new terms.</p>

      <h2>11. Law, disputes and complaints</h2>
      <p>
        These terms follow the laws of India. We&apos;ll always try to sort out a problem by talking first. If that doesn&apos;t work, courts in{" "}
        {city}, Telangana have jurisdiction. For any complaint, contact our Grievance Officer. We acknowledge complaints within 48 hours and aim
        to resolve them within 30 days.
      </p>
      <GrievanceContact />
    </LegalPage>
  );
}
