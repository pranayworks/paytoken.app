"use client";
import { useState } from "react";
import { FileSpreadsheet } from "lucide-react";
import { useAdminApi } from "./useAdminApi";

// "Test Google Sheet": checks the payments sheet + Gmail connection and says what's wrong in plain words.
export default function SheetCheck() {
  const api = useAdminApi("/api/admin/script-check");
  const [r, setR] = useState(null);
  const [busy, setBusy] = useState(false);
  const run = async () => { setBusy(true); setR(await api("GET")); setBusy(false); };
  const jobs = useAdminApi("/api/admin/reports");
  const job = async (run) => { setBusy(true); setR(await jobs("POST", { run })); setBusy(false); };
  const mail = async () => { setBusy(true); setR(await api("GET", null, "?test=email")); setBusy(false); };
  return (
    <div className="ad-panel" style={{ display: "grid", gap: 10 }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
        <strong style={{ display: "flex", alignItems: "center", gap: 8 }}><FileSpreadsheet size={18} /> Emails, backup &amp; reports</strong>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          <button type="button" className="ad-btn primary" onClick={mail} disabled={busy}>{busy ? "Sending…" : "Send me a test email"}</button>
          <button type="button" className="ad-btn" onClick={() => job("morning")} disabled={busy}>Send morning report now</button>
          <button type="button" className="ad-btn" onClick={() => job("backup")} disabled={busy}>Email a backup now</button>
          <button type="button" className="ad-btn" onClick={() => job("payments")} disabled={busy}>Check waiting payments</button>
          <button type="button" className="ad-btn" onClick={run} disabled={busy}>{busy ? "Testing…" : "Test Google Sheet"}</button>
        </div>
      </div>
      {r && <div className={`ad-notice ${r.ok ? "tone-ok" : "tone-error"}`} role="status">{r.why || r.error || "No answer"}</div>}
    </div>
  );
}
