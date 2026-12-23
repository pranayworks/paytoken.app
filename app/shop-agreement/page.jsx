import LegalPage from "@/components/marketing/LegalPage";
import AgreementText from "@/components/AgreementText";

export const metadata = { title: "Shop service agreement · Paytoken" };

// The agreement shop owners accept when they first open their dashboard (blank copy, for reading before signing up).
export default function ShopAgreement() {
  return (
    <LegalPage title="Shop service agreement" updated="22 December 2026">
      <p>Every shop using Paytoken accepts this agreement online the first time it opens its dashboard. Your own plan and payout share are filled in there.</p>
      <p><a className="btn btn-red" href="/shop-agreement/print" target="_blank" rel="noreferrer">📄 Paper copy to sign (PDF / print)</a></p>
      <AgreementText />
    </LegalPage>
  );
}
