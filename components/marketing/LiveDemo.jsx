import QRCode from "qrcode";
import Link from "next/link";
import { DEMO_PATH, COMPANY } from "@/lib/site";

// "Try it yourself": scan a real QR with your own phone, or use the demo right here.
export default async function LiveDemo() {
  const url = `${COMPANY.site}${DEMO_PATH}`;
  const svg = await QRCode.toString(url, { type: "svg", margin: 1, color: { dark: "#22110c", light: "#ffffff" } });
  return (
    <section className="mk-sec mk-dark" id="live-demo">
      <div className="wrap mk-demo">
        <div>
          <span className="badge">Live, not a video</span>
          <h2 style={{ marginTop: 10 }}>Order a tea yourself. Right now.</h2>
          <p className="sub" style={{ color: "#f5e6dc" }}>
            This is a real demo shop running on Paytoken. Scan the QR with your phone camera, add a tea, choose &quot;less sugar&quot;,
            and watch your token appear. It's a test shop, so no money is taken.
          </p>
          <div className="mk-qr">
            <div className="mk-qr-img" dangerouslySetInnerHTML={{ __html: svg }} aria-label="QR code for the live demo shop" role="img" />
            <ol>
              <li>Open your phone camera</li>
              <li>Point it at this QR</li>
              <li>Tap the link, order, get a token</li>
            </ol>
          </div>
          <div className="mk-cta">
            <Link href={DEMO_PATH} className="btn btn-tur">Open the demo shop →</Link>
            <a href="/#demo" className="btn btn-ghost">Book a demo at my shop</a>
          </div>
        </div>
        <div className="mk-device" aria-hidden="true">
          <iframe src={`${DEMO_PATH}?embed=1`} title="Paytoken demo shop" loading="lazy" tabIndex={-1} />
        </div>
      </div>
    </section>
  );
}
