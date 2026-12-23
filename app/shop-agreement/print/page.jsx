import { agreementSections, AGREEMENT_VERSION } from "@/lib/agreement";
import { COMPANY } from "@/lib/site";
import PrintButton from "@/app/bill/[orderId]/PrintButton";

export const metadata = { title: "Shop service agreement (print) · Paytoken", robots: { index: false } };

// Paper copy of the shop service agreement, laid out like a legal document, with signature boxes for both sides.
// Print it and sign by hand, or "Save as PDF" and sign it digitally.
export default function AgreementPrint() {
  const sections = agreementSections({});
  const sig = (who) => (
    <div className="agr-sig">
      <div className="agr-sig-box" />
      <div className="agr-sig-line">Signature</div>
      <div className="agr-sig-row"><span>For: {who}</span></div>
      <div className="agr-sig-row"><span>Name: ______________________</span></div>
      <div className="agr-sig-row"><span>Date: ____ / ____ / ________</span><span>Place: ______________</span></div>
    </div>
  );
  return (
    <main className="agr-page">
      <article className="agr-sheet">
        <header>
          <h1>SHOP SERVICE AGREEMENT</h1>
          <p>between <b>{COMPANY.name}</b>, {COMPANY.address ? `${COMPANY.address}, ` : ""}{COMPANY.city} (&quot;Paytoken&quot;)</p>
          <p>and the Shop named below (&quot;the Shop&quot;)</p>
          <p className="agr-meta">Version {AGREEMENT_VERSION}</p>
        </header>
        <section className="agr-party">
          <div>Shop name: ________________________________________</div>
          <div>Owner / authorised person: ____________________________</div>
          <div>Address: __________________________________________</div>
          <div>Mobile: ____________________ &nbsp; GSTIN / Udyam (if any): ____________________</div>
        </section>
        {sections.map((s, i) => (
          <section key={i} className="agr-sec">
            <h2>{s.title}</h2>
            {(s.paras || []).map((p, k) => <p key={`p${k}`}>{p}</p>)}
            {(s.items || []).map((p, k) => <p key={`i${k}`} className="agr-item">({String.fromCharCode(97 + k)}) &nbsp;{p}</p>)}
          </section>
        ))}
        <section className="agr-sec">
          <p>The parties have read and accepted this Agreement and sign it below.</p>
        </section>
        <div className="agr-sigs">{sig("the Shop (Owner / authorised signatory)")}{sig(`${COMPANY.name} (Authorised signatory)`)}</div>
      </article>
      <PrintButton />
    </main>
  );
}
