import { rupees } from "@/lib/format";

// "Your usual": the last order placed from this phone at this shop.
export default function UsualBanner({ lines, t, noteLabel, onReorder }) {
  if (!lines.length) return null;
  const total = lines.reduce((s, l) => s + l.qty * l.item.price, 0);
  const summary = lines.map((l) => `${l.qty}× ${l.item.name}${l.notes.length ? ` (${l.notes.map(noteLabel).join(", ")})` : ""}`).join(", ");
  // One slim tap bar (not a big card), so the menu stays near the top.
  return (
    <button type="button" className="usual-slim" onClick={onReorder}>
      <span className="usual-slim-txt" title={t.usual}>⭐ {summary}</span>
      <b>⚡ {t.sameAgain} {rupees(total)}</b>
    </button>
  );
}
