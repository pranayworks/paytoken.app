// The counter poster customers actually understand: a big QR and five numbered steps, starting with
// "Open your phone Camera or Google Lens" (many customers didn't know what the QR was for).
// A4 portrait. Every size is in cqw (1cqw = 1% of the poster width), so it looks the same on screen and on paper.
// English + Telugu on every step; the headline also in Hindi.

const RED = "#E8344F", RED_D = "#C81E3A", YEL = "#F5B301", INK = "#1E120D", CREAM = "#FFF8EF", GREY = "#5B4A43";

// Drawn icons (print sharp, no brand logos).
const I = {
  camera: (
    <svg viewBox="0 0 48 48" aria-hidden="true"><rect x="5" y="13" width="38" height="27" rx="6" fill="none" stroke="currentColor" strokeWidth="3.4" /><path d="M17 13l3-5h8l3 5" fill="none" stroke="currentColor" strokeWidth="3.4" strokeLinejoin="round" /><circle cx="24" cy="26.5" r="7.5" fill="none" stroke="currentColor" strokeWidth="3.4" /></svg>
  ),
  aim: (
    <svg viewBox="0 0 48 48" aria-hidden="true"><path d="M6 15V9a3 3 0 0 1 3-3h6M33 6h6a3 3 0 0 1 3 3v6M42 33v6a3 3 0 0 1-3 3h-6M15 42H9a3 3 0 0 1-3-3v-6" fill="none" stroke="currentColor" strokeWidth="3.4" strokeLinecap="round" /><rect x="15" y="15" width="7" height="7" fill="currentColor" /><rect x="26" y="15" width="7" height="7" fill="currentColor" /><rect x="15" y="26" width="7" height="7" fill="currentColor" /><rect x="27" y="27" width="4" height="4" fill="currentColor" /></svg>
  ),
  cart: (
    <svg viewBox="0 0 48 48" aria-hidden="true"><path d="M5 8h6l5 23h22l4-15H14" fill="none" stroke="currentColor" strokeWidth="3.4" strokeLinecap="round" strokeLinejoin="round" /><circle cx="19" cy="39" r="3.2" fill="currentColor" /><circle cx="35" cy="39" r="3.2" fill="currentColor" /></svg>
  ),
  upi: (
    <svg viewBox="0 0 48 48" aria-hidden="true"><rect x="13" y="4" width="22" height="40" rx="5" fill="none" stroke="currentColor" strokeWidth="3.4" /><path d="M19 24l4 4 8-9" fill="none" stroke="currentColor" strokeWidth="3.6" strokeLinecap="round" strokeLinejoin="round" /><path d="M21 38h6" stroke="currentColor" strokeWidth="3.4" strokeLinecap="round" /></svg>
  ),
  token: (
    <svg viewBox="0 0 48 48" aria-hidden="true"><path d="M6 14a3 3 0 0 1 3-3h30a3 3 0 0 1 3 3v6a4 4 0 0 0 0 8v6a3 3 0 0 1-3 3H9a3 3 0 0 1-3-3v-6a4 4 0 0 0 0-8z" fill="none" stroke="currentColor" strokeWidth="3.4" strokeLinejoin="round" /><text x="24" y="29.5" textAnchor="middle" fontSize="14" fontWeight="800" fill="currentColor" fontFamily="system-ui, sans-serif">#7</text></svg>
  ),
};

const STEPS = [
  { icon: "camera", en: <>Open your phone <b>Camera</b> or <b>Google Lens</b></>, te: "ఫోన్ కెమెరా లేదా Google Lens తెరవండి", key: true },
  { icon: "aim", en: <>Point at this <b>QR code</b> and tap the link</>, te: "ఈ QR వైపు చూపించి, లింక్ నొక్కండి" },
  { icon: "cart", en: <>Choose your items and tap <b>Pay</b></>, te: "మీకు కావలసినవి ఎంచుకుని Pay నొక్కండి" },
  { icon: "upi", en: <>Pay by <b>UPI</b>: GPay, PhonePe, Paytm</>, te: "ఏ UPI యాప్‌తోనైనా చెల్లించండి" },
  { icon: "token", en: <>Get a <b>token number</b>. Collect when called</>, te: "టోకెన్ వస్తుంది, పిలిచాక తీసుకోండి" },
];

export default function StepsPoster({ shopName, area = "", qrSvg, url = "", court = false }) {
  const shortUrl = url.replace(/^https?:\/\//, "");
  const nameSize = shopName.length > 28 ? 5.4 : shopName.length > 18 ? 6.4 : 7.6;
  return (
    <div className="token-poster" style={{
      containerType: "inline-size", width: "100%", aspectRatio: "210 / 297", position: "relative", overflow: "hidden",
      display: "flex", flexDirection: "column", background: CREAM, color: INK,
      fontFamily: "Figtree, 'Noto Sans Telugu', 'Noto Sans Devanagari', system-ui, sans-serif", WebkitPrintColorAdjust: "exact", printColorAdjust: "exact",
    }}>
      {/* Header: the shop */}
      <div style={{ background: RED, color: "#fff", padding: "2cqw 6cqw 1.8cqw", textAlign: "center" }}>
        <div style={{ fontWeight: 800, fontSize: `${nameSize}cqw`, lineHeight: 1.05, letterSpacing: "-0.02em" }}>{shopName}</div>
        {area && <div style={{ fontSize: "2.8cqw", fontWeight: 600, opacity: 0.95, marginTop: "0.6cqw" }}>{area}</div>}
      </div>

      {/* The QR (left, big) + what it is for (right) */}
      <div style={{ display: "grid", gridTemplateColumns: "42cqw 1fr", gap: "4cqw", alignItems: "center", padding: "3.4cqw 5cqw 0" }}>
        <div style={{ display: "grid", justifyItems: "center" }}>
          <div style={{ position: "relative", width: "40cqw", height: "40cqw", background: "#fff", borderRadius: "3cqw", padding: "2.4cqw", boxShadow: "0 1.2cqw 3cqw rgba(30,18,13,.14)" }}>
            {[["top", "left"], ["top", "right"], ["bottom", "left"], ["bottom", "right"]].map(([v, h]) => (
              <span key={v + h} aria-hidden="true" style={{ position: "absolute", [v]: "-1.4cqw", [h]: "-1.4cqw", width: "8cqw", height: "8cqw", [`border${v[0].toUpperCase() + v.slice(1)}`]: `1.3cqw solid ${RED}`, [`border${h[0].toUpperCase() + h.slice(1)}`]: `1.3cqw solid ${RED}`, borderRadius: v === "top" ? (h === "left" ? "3cqw 0 0 0" : "0 3cqw 0 0") : (h === "left" ? "0 0 0 3cqw" : "0 0 3cqw 0") }} />
            ))}
            <div className="tp-qr" style={{ width: "100%", height: "100%" }} dangerouslySetInnerHTML={{ __html: qrSvg || "" }} />
          </div>
          <div style={{ marginTop: "2.4cqw", background: INK, color: "#fff", borderRadius: "10cqw", padding: "0.9cqw 3.6cqw", fontWeight: 800, fontSize: "3.2cqw", letterSpacing: "0.1em", whiteSpace: "nowrap" }}>SCAN ME</div>
        </div>
        <div>
          <div style={{ fontWeight: 800, fontSize: "6cqw", lineHeight: 1.08, letterSpacing: "-0.02em" }}>Order &amp; pay on your phone</div>
          <div style={{ fontWeight: 700, fontSize: "3.6cqw", lineHeight: 1.3, marginTop: "1.4cqw", color: RED_D }}>మీ ఫోన్‌లోనే ఆర్డర్ చేసి చెల్లించండి</div>
          <div style={{ fontWeight: 600, fontSize: "3cqw", lineHeight: 1.3, marginTop: "0.8cqw", color: GREY }}>अपने फ़ोन से ऑर्डर करें और पेमेंट करें</div>
          <div style={{ display: "inline-block", marginTop: "2.2cqw", background: "#fff", border: `0.4cqw solid ${RED}`, color: RED_D, borderRadius: "2cqw", padding: "0.8cqw 2cqw", fontWeight: 800, fontSize: "3cqw" }}>No app needed ✓</div>
        </div>
      </div>

      {/* The steps */}
      <ol style={{ listStyle: "none", margin: "2.8cqw 5cqw 0", padding: 0, display: "grid", gap: "0.9cqw" }}>
        {STEPS.map((s, i) => (
          <li key={i} style={{ display: "grid", gridTemplateColumns: "6.6cqw 6.2cqw 1fr", alignItems: "center", gap: "2cqw", padding: "0.9cqw 2.2cqw", borderRadius: "2.4cqw", background: s.key ? YEL : "#fff", border: `0.4cqw solid ${s.key ? YEL : "#EADFD3"}` }}>
            <span style={{ width: "6.6cqw", height: "6.6cqw", borderRadius: "50%", background: s.key ? INK : RED, color: "#fff", display: "grid", placeItems: "center", fontWeight: 800, fontSize: "4.2cqw" }}>{i + 1}</span>
            <span style={{ width: "6.2cqw", height: "6.2cqw", color: s.key ? INK : RED_D, display: "block" }}>{I[s.icon]}</span>
            <span style={{ display: "grid", gap: "0.3cqw" }}>
              <span style={{ fontSize: "3.2cqw", fontWeight: 600, lineHeight: 1.2 }}>{s.en}</span>
              <span style={{ fontSize: "2.75cqw", fontWeight: 600, lineHeight: 1.25, color: s.key ? INK : GREY }}>{s.te}</span>
            </span>
          </li>
        ))}
      </ol>

      <div style={{ flex: 1, minHeight: "1.5cqw" }} />

      {/* Footer: safety + can't scan + brand */}
      <div style={{ textAlign: "center", fontSize: "2.5cqw", fontWeight: 600, color: GREY, padding: "0 6cqw 1.2cqw" }}>
        {court ? <>🍽️ One QR for every shop here · each shop is paid separately</> : <>🛡️ Pay only when the page shows <b style={{ color: INK }}>{shopName}</b> ✓ Verified</>}
      </div>
      <div style={{ background: INK, color: "#fff", padding: "1.6cqw 6cqw", display: "flex", alignItems: "center", justifyContent: "space-between", gap: "2cqw" }}>
        <div style={{ flex: "1 1 auto", minWidth: 0, fontSize: shortUrl.length > 60 ? "1.9cqw" : shortUrl.length > 34 ? "2.15cqw" : "2.5cqw", fontWeight: 600, lineHeight: 1.25, overflowWrap: "anywhere" }}>
          {shortUrl ? <>Camera not working? Type <b style={{ color: YEL }}>{shortUrl}</b></> : null}
        </div>
        <div style={{ flex: "none", display: "flex", alignItems: "center", gap: "1cqw", fontWeight: 800, fontSize: "3cqw", whiteSpace: "nowrap" }}>
          <span style={{ fontWeight: 600, fontSize: "2.4cqw" }}>by</span>
          <span style={{ color: "#FF6B80" }}>Pay</span><span style={{ background: YEL, color: INK, borderRadius: "1cqw", padding: "0.2cqw 1.2cqw" }}>token</span>
        </div>
      </div>
    </div>
  );
}
