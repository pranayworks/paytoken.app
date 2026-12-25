import LegalPage from "@/components/marketing/LegalPage";
import GrievanceContact from "@/components/marketing/GrievanceContact";
import { COMPANY, LEGAL_UPDATED } from "@/lib/site";

export const metadata = { title: "Privacy policy · Paytoken" };

// Written to match what the app really collects. If a new feature collects something new, update this page first.
export default function Privacy() {
  return (
    <LegalPage title="Privacy policy" updated={LEGAL_UPDATED}>
      <p>
        {COMPANY.name} (&quot;Paytoken&quot;, &quot;we&quot;, &quot;us&quot;) runs QR ordering for tea stalls, tiffin centres and other small
        shops in India. This Privacy Policy explains what personal data we collect, why, who we share it with, how long we keep it,
        and the rights you have under India&apos;s Digital Personal Data Protection Act, 2023 and its Rules (&quot;DPDP law&quot;).
      </p>
      <p>We collect only what we need to run the service. <strong>We never sell your personal data, and we don&apos;t show ads.</strong></p>

      <h2>1. Customers who order at a shop</h2>
      <p>You can order without creating an account. Depending on how you order, we may collect:</p>
      <ul>
        <li><strong>Your order:</strong> the items, choices (for example &quot;less sugar&quot;), amount, date and time, token number, pickup code, and whether you paid by UPI or cash.</li>
        <li><strong>Mobile number:</strong> only when you pay online, because our payment partner needs it to process the payment. It is sent to the payment partner and is not saved in our order records. Your phone may remember it so you don&apos;t have to type it again.</li>
        <li><strong>Name and email:</strong> only if you choose to give them (for example to receive a receipt or a reply from us). We don&apos;t ask for them to place an order.</li>
        <li><strong>Payment details:</strong> the payment reference and status. Your UPI PIN, card number and bank details go only to the payment partner. We never see or store them.</li>
        <li><strong>Rewards (optional):</strong> if a shop offers rewards and you enter your mobile number, rewards are counted with a one-way code derived from it, not the number.</li>
        <li><strong>&quot;Your order is ready&quot; message:</strong> if you give your mobile number when ordering, it is kept with that order only to send you one WhatsApp message when the order is ready, and is deleted automatically within 24 hours.</li>
        <li><strong>Name on cup (optional):</strong> a first name you type so the shop knows whose item is whose. It is shown to the shop with that order only.</li>
        <li><strong>Ready alerts (optional):</strong> if you turn on &quot;Alert me when ready&quot;, your browser&apos;s notification address is stored with that order only, to send the alert.</li>
        <li><strong>Feedback:</strong> a 👍/👎 and any short note you choose to write. The shop sees it.</li>
        <li><strong>Fraud protection:</strong> a scrambled one-way code made from your network address and browser, never the address itself. We use it to stop fake or repeated orders.</li>
      </ul>
      <p><strong>Why:</strong> to take your order, confirm payment, give you a token, let the shop hand over the right order, handle refunds and complaints, and keep the service safe.</p>
      <p>
        <strong>The shop:</strong> your order is with the shop, so the shop sees your order, token, payment status and feedback. Each shop
        sees only its own orders.
      </p>

      <h2>2. Shop owners and their staff</h2>
      <ul>
        <li><strong>Account:</strong> name, email, mobile/WhatsApp number and password (stored scrambled; we can&apos;t read it).</li>
        <li><strong>Shop:</strong> shop name, area, type, opening hours, menu, prices and settings.</li>
        <li><strong>Business records:</strong> orders, sales reports, plan, payments made to Paytoken and invoices.</li>
        <li>
          <strong>Payment account:</strong> customer payments go to your shop&apos;s own Cashfree account. You give your Cashfree app ID and secret key in Settings; we store them locked (encrypted) and use them only to create your customers&apos; payments. Your bank details stay with Cashfree.
        </li>
        <li><strong>Staff:</strong> name, mobile number, role, and attendance times (entry, exit and breaks) recorded when staff mark attendance.</li>
        <li><strong>Messages:</strong> if you turn on the daily WhatsApp summary or we send renewal reminders, we use your WhatsApp number for that.</li>
      </ul>
      <p><strong>Why:</strong> to run your shop&apos;s ordering, show your reports, pay out your money, bill you for your plan, send reminders and give support.</p>

      <h2>3. People who book a demo, refer a shop or give a testimonial</h2>
      <ul>
        <li><strong>Demo requests and referrals:</strong> your name, mobile number, shop name, type and area, preferred time and message. For a referral, also the name and number of the person who referred the shop.</li>
        <li><strong>Testimonials:</strong> your name, shop name, area, quote, rating and photo, shown on our website only with your permission. Ask us any time and we&apos;ll remove it.</li>
      </ul>
      <p><strong>Why:</strong> to contact you about Paytoken and to show real reviews. If someone referred you and you don&apos;t want to hear from us, tell us and we&apos;ll delete your details.</p>

      <h2>4. On your phone or computer</h2>
      <p>
        We don&apos;t use advertising or tracking cookies. Our pages save a few things in your own browser so they work smoothly: your chosen
        language, your login (for shop owners and our team), your last order at a shop (for &quot;order your usual&quot;), and your mobile
        number if you paid online. You can clear these any time from your browser settings.
      </p>

      <h2>5. Consent and your choices</h2>
      <ul>
        <li>By placing an order, booking a demo or creating a shop account, you agree to us using your data as described here, only for these purposes.</li>
        <li>You can <strong>withdraw consent</strong> at any time by writing to us. We&apos;ll then stop using your data, except where the law requires us to keep it (for example tax and payment records). Withdrawing doesn&apos;t affect what was done before.</li>
        <li>We don&apos;t knowingly collect personal data of children under 18 beyond the details of an order. Paytoken is meant for adults; shop accounts are only for adults.</li>
      </ul>

      <h2>6. Who we share data with</h2>
      <p>We share only what each one needs to do its job, under agreements that require them to protect it:</p>
      <ul>
        <li><strong>The shop</strong> you order from (your order, token, payment status and feedback).</li>
        <li><strong>Payment partner</strong> (Cashfree Payments): payments, refunds, shop bank verification and payouts.</li>
        <li><strong>Database and hosting:</strong> Supabase (our database, stored in Mumbai, India) and Vercel (website hosting).</li>
        <li><strong>Messages:</strong> Google (Gmail) and Resend for emails, and WhatsApp by Meta for summaries and reminders to shop owners.</li>
        <li><strong>Error monitoring:</strong> Sentry, which receives technical details of errors (page, browser, time) so we can fix problems. We do not send payment details to it.</li>
        <li><strong>Fonts:</strong> our pages load fonts from Google Fonts, which receives your network address like any website visit.</li>
        <li><strong>The law:</strong> government or police, only when the law requires it.</li>
      </ul>
      <p>Some of these partners may process data outside India, in countries the Government of India allows. We don&apos;t send data anywhere the law forbids.</p>

      <h2>7. How long we keep it</h2>
      <ul>
        <li><strong>Orders and payment records:</strong> while the shop uses Paytoken and after that for as long as tax and accounting laws require (generally up to 8 years). Then deleted.</li>
        <li><strong>Shop owner accounts:</strong> while the account is active; deleted or made anonymous after it is closed, except records we must keep by law.</li>
        <li><strong>Demo requests and referrals:</strong> up to 12 months if we don&apos;t start working together.</li>
        <li><strong>Security logs:</strong> at least 1 year, as the DPDP Rules require, to investigate misuse.</li>
      </ul>

      <h2>8. How we protect it</h2>
      <ul>
        <li>All traffic is encrypted (HTTPS). Each shop can see only its own data, enforced by the database itself.</li>
        <li>Only a small, named team can open the team console, and every change there is logged.</li>
        <li>We don&apos;t store full bank account numbers, UPI PINs or card details.</li>
        <li>If a data breach ever affects you, we will tell you and the Data Protection Board of India, as the law requires, and explain what we are doing about it.</li>
      </ul>

      <h2>9. Your rights</h2>
      <p>Under the DPDP law you can ask us to:</p>
      <ul>
        <li><strong>See</strong> a summary of your personal data we hold and who we shared it with.</li>
        <li><strong>Correct, complete or update</strong> it.</li>
        <li><strong>Delete</strong> it, unless the law requires us to keep it.</li>
        <li><strong>Nominate</strong> someone to use these rights for you if you die or can&apos;t act yourself.</li>
        <li><strong>Complain</strong> to our Grievance Officer.</li>
      </ul>
      <p>
        Write to the Grievance Officer below with your request and the mobile number or email you used with us. We may ask you to confirm it is
        you. We reply as soon as we can, and in any case within <strong>90 days</strong>. If you are not satisfied with our reply, you can
        complain to the Data Protection Board of India.
      </p>
      <GrievanceContact />

      <h2>10. Changes</h2>
      <p>If we change this policy, we&apos;ll update the date at the top. For important changes, shop owners will be told in their dashboard or on WhatsApp before they take effect.</p>
    </LegalPage>
  );
}
