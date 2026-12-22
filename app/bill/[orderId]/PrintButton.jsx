"use client";
// "Save as PDF": the phone's print screen has a "Save as PDF" printer.
export default function PrintButton() {
  return (
    <div className="bill-actions no-print">
      <button type="button" className="btn-ok" onClick={() => window.print()}>🧾 Save as PDF / Print</button>
      <p className="muted" style={{ fontSize: 13, margin: 0 }}>On the next screen, choose &quot;Save as PDF&quot; as the printer.</p>
    </div>
  );
}
