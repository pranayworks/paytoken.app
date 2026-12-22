// The counter poster: a giant token ticket with a mystery "#?" token. The QR sits in the ticket stub.
// A4 portrait. Every size is in cqw (1cqw = 1% of the poster width), so it looks the same on screen and on paper.
// qrSvg: an SVG string of the QR (crisp at any print size). url: printed at the bottom for people who can't scan.

import { INSTAGRAM } from "@/lib/site";

const RED = "#E8344F", RED_D = "#CC1F3C", YEL = "#F5B301", INK = "#22110C", CREAM = "#FFF8EF";

function ChaiGlass({ style }) {
  // A cutting-chai glass with steam: drawn, so it prints sharp.
  return (
    <svg viewBox="0 0 120 170" style={style} aria-hidden="true">
      <g fill="none" stroke="#fff" strokeWidth="5" strokeLinecap="round" opacity=".9">
        <path d="M42 50c-10-12 10-18 0-32" /><path d="M62 46c-10-12 10-18 0-32" /><path d="M82 50c-10-12 10-18 0-32" />
      </g>
      <path d="M18 62h84l-10 98a8 8 0 0 1-8 7H36a8 8 0 0 1-8-7z" fill="#fff" opacity=".35" />
      <path d="M23 82h74l-7.5 76a6 6 0 0 1-6 5H36.5a6 6 0 0 1-6-5z" fill="#C0702A" />
      <path d="M23 82h74l-1.4 14H24.4z" fill="#E9B27A" />
      <g stroke="#fff" strokeWidth="3" opacity=".45"><path d="M36 64l6 98" /><path d="M60 64v100" /><path d="M84 64l-6 98" /></g>
      <path d="M18 62h84" stroke="#fff" strokeWidth="6" strokeLinecap="round" />
    </svg>
  );
}

// A plain camera outline (not Instagram's logo), drawn so it prints sharp.
function CameraIcon({ size }) {
  return (
    <svg viewBox="0 0 24 24" style={{ width: size, height: size, flex: "none" }} aria-hidden="true">
      <rect x="3" y="3" width="18" height="18" rx="5" fill="none" stroke="currentColor" strokeWidth="2.2" />
      <circle cx="12" cy="12" r="4.2" fill="none" stroke="currentColor" strokeWidth="2.2" />
      <circle cx="17.3" cy="6.7" r="1.3" fill="currentColor" />
    </svg>
  );
}

const STEPS = [
  ["📱", "Scan", "స్కాన్"],
  ["💳", "Pay", "UPI / Cash"],
  ["🎟️", "Get token", "టోకెన్"],
  ["☕", "Collect", "తీసుకోండి"],
];

// The same poster also works for Paytoken's own marketing (variant="business"): it speaks to shop owners
// and its QR opens the Paytoken website instead of a shop's menu.
const BUSINESS = {
  bubble: <>Free<br />demo! 🎁</>,
  headline: <>Khata కి<br />bye bye!</>,
  sub: "Shop owners: QR ordering + UPI + tokens.",
  ticketTop: "YOUR SHOP",
  ticketBig: "₹0",
  ticketLine: "khata loss. Scan to see how 👉",
  ticketTe: "మీ shop కి Paytoken",
  steps: [["📱", "Scan", "స్కాన్"], ["🎁", "Free demo", "ఫ్రీ demo"], ["🧾", "QR at shop", "మీ shop లో"], ["💰", "No khata", "Khata zero"]],
  bottom: "WhatsApp 80749 35169 · Hyderabad",
};

export default function TokenPoster({ shopName, area = "", qrSvg, url = "", variant = "shop", shopInstagram = "" }) {
  const B = variant === "business" ? BUSINESS : null;
  const steps = B ? B.steps : STEPS;
  const shortUrl = url.replace(/^https?:\/\//, "");
  const nameSize = shopName.length > 26 ? 5.6 : shopName.length > 16 ? 6.6 : 8;
  // Two Instagram lines need room: tighten the gaps so everything stays on one A4 page.
  const t = shopInstagram ? (shopName.length > 26 ? 0.3 : 0.55) : shopName.length > 26 ? 0.45 : 0.75;
  const gap = (n) => `${(n * t).toFixed(2)}cqw`;
  const notch = (side) => ({ position: "absolute", [side]: "-3cqw", top: "calc(50% - 3cqw)", width: "6cqw", height: "6cqw", borderRadius: "50%", background: RED });
  return (
    <div className="token-poster" style={{
      containerType: "inline-size", width: "100%", aspectRatio: "210 / 297", position: "relative", overflow: "hidden",
      display: "flex", flexDirection: "column",
      background: `radial-gradient(circle at 12% 6%, #ff5a72 0 20%, transparent 20.2%), radial-gradient(circle at 98% 44%, ${RED_D} 0 16%, transparent 16.2%), ${RED}`,
      color: "#fff", fontFamily: "Figtree, 'Noto Sans Telugu', 'Noto Sans Devanagari', system-ui, sans-serif", WebkitPrintColorAdjust: "exact", printColorAdjust: "exact",
    }}>
      {/* a few faded tokens in the corners */}
      {[["84cqw", "44cqw", 14, 12]].map(([l, t, r, n]) => (
        <div key={n} aria-hidden="true" style={{ position: "absolute", left: l, top: t, transform: `rotate(${r}deg)`, background: "rgba(255,255,255,.13)", borderRadius: "1.2cqw", padding: "0.5cqw 1.4cqw", fontWeight: 800, fontSize: "3cqw" }}>#{n}</div>
      ))}

      {/* header: shop + chai glass */}
      <div style={{ position: "relative", padding: `${gap(4.2)} 6cqw 0`, display: "grid", gridTemplateColumns: "1fr auto", gap: "3cqw", alignItems: "start" }}>
        <div>
          <div style={{ fontWeight: 800, fontSize: `${nameSize}cqw`, lineHeight: 1.05, letterSpacing: "-0.03em" }}>{shopName}</div>
          {area && <div style={{ fontSize: "3.2cqw", opacity: 0.92, marginTop: "1cqw" }}>{B ? "" : "📍 "}{area}</div>}
        </div>
        <div style={{ position: "relative", width: "16cqw", textAlign: "center" }}>
          <ChaiGlass style={{ width: "9.5cqw", display: "block", margin: "0 auto" }} />
          <div style={{ marginTop: "0.4cqw", background: "#fff", color: INK, borderRadius: "2cqw", padding: "0.7cqw 0.8cqw", fontWeight: 800, fontSize: "2.4cqw", lineHeight: 1.2, transform: "rotate(-4deg)" }}>{B ? B.bubble : <>No app<br />needed! 🙌</>}</div>
        </div>
      </div>

      <div style={{ position: "relative", padding: `${gap(1.5)} 6cqw 0` }}>
        <div style={{ fontWeight: 800, fontSize: "7.8cqw", lineHeight: 1.1, color: "#FFE08A" }}>{B ? B.headline : <>లైన్ వద్దు.<br />Scan చేయండి!</>}</div>
        <div style={{ fontWeight: 600, fontSize: "3.5cqw", marginTop: "1cqw" }}>{B ? B.sub : "Skip the queue. Order & pay on your phone."}</div>
      </div>

      {/* THE TICKET */}
      <div style={{ position: "relative", margin: `${gap(3)} auto 0`, width: "88cqw", transform: "rotate(-2.5deg)", filter: "drop-shadow(0 2cqw 2.5cqw rgba(0,0,0,.25))" }}>
        <div style={{ position: "relative", display: "grid", gridTemplateColumns: "1fr 39cqw", background: YEL, borderRadius: "3cqw", color: INK }}>
          <div style={notch("left")} />
          <div style={notch("right")} />
          <div style={{ padding: "4cqw 2cqw 4cqw 6cqw", display: "flex", flexDirection: "column", justifyContent: "center" }}>
            <div style={{ fontWeight: 800, fontSize: "3cqw", letterSpacing: "0.18em" }}>{B ? B.ticketTop : "YOUR TOKEN"}</div>
            <div style={{ fontWeight: 800, fontSize: "18cqw", lineHeight: 0.95, color: RED_D, letterSpacing: "-0.05em" }}>{B ? B.ticketBig : "#?"}</div>
            <div style={{ fontWeight: 800, fontSize: "3.5cqw", lineHeight: 1.25, marginTop: "1.5cqw" }}>{B ? B.ticketLine : "Scan to find out 👉"}</div>
            <div style={{ fontWeight: 600, fontSize: "3.1cqw", marginTop: "0.6cqw" }}>{B ? B.ticketTe : "మీ టోకెన్ నంబర్ ఎంత?"}</div>
          </div>
          <div style={{ position: "relative", borderLeft: `0.6cqw dashed ${INK}40`, padding: "3.6cqw 4cqw 2.4cqw 3.6cqw", display: "grid", justifyItems: "center" }}>
            <div style={{ position: "relative", width: "30cqw", height: "30cqw", background: "#fff", borderRadius: "2.4cqw", padding: "1.8cqw" }}>
              {[["top", "left"], ["top", "right"], ["bottom", "left"], ["bottom", "right"]].map(([v, h]) => (
                <span key={v + h} aria-hidden="true" style={{ position: "absolute", [v]: "-1.2cqw", [h]: "-1.2cqw", width: "6cqw", height: "6cqw", [`border${v[0].toUpperCase() + v.slice(1)}`]: `1.1cqw solid ${INK}`, [`border${h[0].toUpperCase() + h.slice(1)}`]: `1.1cqw solid ${INK}`, borderRadius: v === "top" ? (h === "left" ? "2.4cqw 0 0 0" : "0 2.4cqw 0 0") : (h === "left" ? "0 0 0 2.4cqw" : "0 0 2.4cqw 0") }} />
              ))}
              <div className="tp-qr" style={{ width: "100%", height: "100%" }} dangerouslySetInnerHTML={{ __html: qrSvg || "" }} />
            </div>
            <div style={{ marginTop: "2cqw", fontWeight: 800, fontSize: "3.1cqw", letterSpacing: "0.12em" }}>SCAN ME</div>
          </div>
        </div>
      </div>

      {/* steps */}
      <div style={{ position: "relative", display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: "2cqw", margin: `${gap(2.4)} 5cqw 0`, textAlign: "center" }}>
        {steps.map(([icon, en, te], i) => (
          <div key={en} style={{ position: "relative" }}>
            <div style={{ width: "9cqw", height: "9cqw", margin: "0 auto", borderRadius: "50%", background: CREAM, display: "grid", placeItems: "center", fontSize: "4.6cqw", boxShadow: "0 1cqw 0 rgba(0,0,0,.15)" }}>{icon}</div>
            {i < 3 && <div aria-hidden="true" style={{ position: "absolute", top: "2.9cqw", right: "-3.3cqw", fontWeight: 800, fontSize: "4cqw", color: "#FFE08A" }}>→</div>}
            <div style={{ fontWeight: 800, fontSize: "3cqw", marginTop: "1cqw", lineHeight: 1.15 }}>{en}</div>
            <div style={{ fontWeight: 600, fontSize: "2.7cqw", opacity: 0.92 }}>{te}</div>
          </div>
        ))}
      </div>

      <div style={{ flex: 1 }} />
      <div style={{ position: "relative", textAlign: "center", fontWeight: 800, fontSize: "3.2cqw", padding: `${gap(1)} 6cqw ${gap(1.8)}` }}>
        {B ? B.bottom : "Menu in English · తెలుగు · हिंदी"}
        {!B && <div style={{ fontWeight: 600, fontSize: "2.3cqw", opacity: 0.92, marginTop: "0.6cqw" }}>🛡️ Pay only if the page shows <b style={{ fontWeight: 800 }}>{shopName}</b> ✓ Verified</div>}
      </div>

      {/* Instagram: text only (a second QR would be scanned by mistake instead of the menu).
          Paytoken's handle is always there; the shop's own handle is added when it has one. */}
      {(INSTAGRAM || shopInstagram) && (
        <div style={{ position: "relative", display: "grid", gap: "0.5cqw", justifyItems: "center", background: RED_D, padding: `${shopInstagram ? 1 : 1.2}cqw 5cqw`, fontSize: "2.8cqw", fontWeight: 700, textAlign: "center" }}>
          {INSTAGRAM && <div style={{ display: "flex", alignItems: "center", gap: "1.6cqw" }}><CameraIcon size="3.6cqw" /><span>Follow us on Instagram <b style={{ fontWeight: 800 }}>{INSTAGRAM.handle}</b></span></div>}
          {shopInstagram && <div style={{ display: "flex", alignItems: "center", gap: "1.6cqw" }}><CameraIcon size="3.6cqw" /><span>{shopName.length > 20 ? "Our shop" : shopName} on Instagram <b style={{ fontWeight: 800, color: "#FFE08A" }}>@{shopInstagram}</b></span></div>}
        </div>
      )}

      {/* footer */}
      <div style={{ position: "relative", background: CREAM, color: INK, padding: `${shopInstagram ? 1.6 : 2.2}cqw 6cqw`, display: "flex", alignItems: "center", justifyContent: "space-between", gap: "2cqw" }}>
        {/* A long address (a shop with no short link) wraps onto a second line instead of running into "by Paytoken". */}
        <div style={{ flex: "1 1 auto", minWidth: 0, fontSize: shortUrl.length > 60 ? "1.9cqw" : shortUrl.length > 34 ? "2.15cqw" : "2.5cqw", fontWeight: 600, lineHeight: 1.25, overflowWrap: "anywhere" }}>{shortUrl ? <>Can&apos;t scan? <b>{shortUrl}</b></> : null}</div>
        <div style={{ flex: "none", display: "flex", alignItems: "center", gap: "1cqw", fontWeight: 800, fontSize: "3cqw", whiteSpace: "nowrap" }}>
          <span style={{ fontWeight: 600, fontSize: "2.4cqw" }}>by</span>
          <span style={{ color: RED }}>Pay</span><span style={{ background: YEL, borderRadius: "1cqw", padding: "0.2cqw 1.2cqw" }}>token</span>
        </div>
      </div>
    </div>
  );
}
