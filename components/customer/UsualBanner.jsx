import { rupees } from "@/lib/format";

// "Your usual": the last order placed from this phone at this shop.
export default function UsualBanner({ lines, t, noteLabel, onReorder }) {
  if (!lines.length) return null;
  const total = lines.reduce((s, l) => s + l.qty * l.item.price, 0);
  const summary = lines.map((l) => `${l.qty}× ${l.item.name}${l.notes.length ? ` (${l.notes.map(noteLabel).join(", ")})` : ""}`).join(", ");
  return (
    <div className="card row" style={{ justifyContent: "space-between", marginBottom: 14, borderColor: "var(--tur)", borderWidth: 2 }}>
      <div style={{ flex: "1 1 200px" }}>
        <div style={{ fontWeight: 800 }}>⭐ {t.usual}</div>
        <div className="muted" style={{ fontSize: 14 }}>{summary} · {rupees(total)}</div>
      </div>
      <button className="btn-tur" onClick={onReorder}>⚡ {t.sameAgain} {rupees(total)}</button>
    </div>
  );
}
