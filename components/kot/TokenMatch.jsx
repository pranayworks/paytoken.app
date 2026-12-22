"use client";
import { useRef, useState } from "react";
import { supabaseBrowser } from "@/lib/supabaseBrowser";
import { useTr, useOwnerText } from "@/components/owner/OwnerShell";
import { translateServer } from "@/lib/ownerTe";

export async function handOver(shopId, token) {
  const { data, error } = await supabaseBrowser().rpc("hand_over", { p_shop_id: shopId, p_token: token });
  if (error) return { ok: false, message: error.message };
  return data;
}

// Counter check: type the token number the customer shows, then hand over.
export default function TokenMatch({ shopId, onDone }) {
  const tr = useTr();
  const { lang } = useOwnerText();
  const [value, setValue] = useState("");
  const [result, setResult] = useState(null);
  const [busy, setBusy] = useState(false);
  const inputRef = useRef(null);

  const submit = async (e) => {
    e.preventDefault();
    const token = parseInt(value, 10);
    if (!token) return;
    setBusy(true);
    const r = await handOver(shopId, token);
    const summary = r.ok && r.items ? " " + r.items.filter((i) => i.qty > 0).map((i) => `${i.qty} × ${i.name}${i.who ? ` (${i.who})` : ""}${i.notes?.length ? ` (${i.notes.join(", ")})` : ""}`).join(", ") : "";
    setResult({ ...r, message: r.message + summary });
    setBusy(false);
    setValue("");
    inputRef.current?.focus();
    onDone();
  };

  return (
    <form onSubmit={submit} className="card" style={{ marginBottom: 16 }}>
      <div className="row">
        <div style={{ marginRight: "auto" }}>
          <div style={{ fontWeight: 800, fontSize: 18 }}>{tr("Match customer token")}</div>
          {lang === "en" && <div className="muted te" style={{ fontSize: 14 }}>కస్టమర్ టోకెన్ నంబర్ టైప్ చేయండి</div>}
        </div>
        <input ref={inputRef} value={value} onChange={(e) => setValue(e.target.value.replace(/\D/g, "").slice(0, 5))} inputMode="numeric"
          placeholder={tr("Token")} aria-label="Customer token number" style={{ width: 130, minHeight: 50, fontSize: 24, fontWeight: 800 }} />
        <button className="btn-red" disabled={busy || !value} style={{ minHeight: 50 }}>{tr("Match & hand over")}</button>
      </div>
      {result && <p role="status" className={result.ok ? "okmsg" : "err"} style={{ marginBottom: 0 }}>{translateServer(lang, result.message)}</p>}
      <p className="muted" style={{ fontSize: 13, marginBottom: 0 }}>
        {tr("Quick check: the green LIVE clock on the customer's phone should be ticking. A frozen screen means a screenshot.")}
      </p>
    </form>
  );
}
