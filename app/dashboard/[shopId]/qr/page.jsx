"use client";
import { use, useEffect, useState } from "react";
import QRCode from "qrcode";
import ShopFrame from "@/components/owner/ShopFrame";
import QuickCards from "@/components/owner/QuickCards";
import { hasFeature } from "@/lib/features";
import { INSTAGRAM, igHandle } from "@/lib/site";

function QrPoster({ shop }) {
  const [url, setUrl] = useState("");
  const [img, setImg] = useState("");
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    const base = (process.env.NEXT_PUBLIC_SITE_URL || window.location.origin).replace(/\/+$/, "");
    // The short link (/ravi-tea) when the shop has one: an easier QR and easier to type. Both always work.
    const link = shop.slug ? `${base}/${shop.slug}` : `${base}/s/${shop.id}`;
    setUrl(link);
    QRCode.toDataURL(link, { width: 600, margin: 1 }).then(setImg);
  }, [shop.id, shop.slug]);

  const copy = async () => {
    await navigator.clipboard.writeText(url);
    setCopied(true);
  };

  return (
    <div className="grid" style={{ alignItems: "start", gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 300px), 1fr))", gap: 28 }}>
      <div className="band" style={{ borderRadius: 24, padding: 28, textAlign: "center" }}>
        <h2 style={{ fontSize: 30 }}>{shop.name}</h2>
        <p style={{ fontSize: 18, margin: "6px 0" }}>Scan to order &amp; pay</p>
        {img && <img src={img} alt={`QR code for ${shop.name} menu`} style={{ width: "100%", maxWidth: 260, background: "#fff", borderRadius: 16, padding: 12, margin: "12px auto", display: "block" }} />}
        <p style={{ fontWeight: 600, fontSize: 18, marginBottom: 4 }}>Pay first · Get token · Collect</p>
        <p className="te" style={{ margin: 0 }}>స్కాన్ చేసి ఆర్డర్ చేయండి, టోకెన్ తీసుకోండి</p>
        {INSTAGRAM && <p style={{ margin: "12px 0 0", fontWeight: 700, fontSize: 15 }}>📷 Follow us on Instagram {INSTAGRAM.handle}</p>}
        {igHandle(shop.instagram) && <p style={{ margin: "4px 0 0", fontWeight: 700, fontSize: 15 }}>📷 {shop.name} on Instagram @{igHandle(shop.instagram)}</p>}
      </div>
      <div className="no-print" style={{ display: "grid", gap: 12 }}>
        <h3 style={{ fontSize: 20 }}>Put this outside the shop</h3>
        <ol style={{ margin: 0, paddingLeft: 20, display: "grid", gap: 6 }}>
          <li>Customer scans the QR and the menu opens. No app needed.</li>
          <li>They pay online. No payment means no token, so no khata.</li>
          <li>The order appears on the KOT screen with a token number.</li>
          <li>At the counter, type the token the customer shows. If it matches, hand over.</li>
        </ol>
        <div className="card" style={{ wordBreak: "break-all", fontSize: 14 }}>{url}</div>
        {hasFeature(shop, "tables") && (
          <a className="card" href={`/dashboard/${shop.id}/tables`} style={{ textDecoration: "none" }}>
            🍽️ <strong>Have tables?</strong> Make one QR per table, so orders show the table number and customers can call a waiter. →
          </a>
        )}
        <div className="row">
          <a className="btn btn-red" href={`/poster/${shop.slug || shop.id}`} target="_blank" rel="noreferrer">🎟️ Print the counter poster (A4)</a>
          <a className="btn-soft" href={`/board/${shop.id}`} target="_blank" rel="noreferrer" style={{ textDecoration: "none", padding: "10px 14px", borderRadius: 10 }}>📺 Now serving screen (open on a TV or old phone)</a>
          <button className="btn-soft" onClick={() => window.print()}>Print this simple QR</button>
          <button className="btn-soft" onClick={copy}>{copied ? "Copied" : "Copy link"}</button>
          <a className="btn btn-soft" href={url} target="_blank" rel="noreferrer">Open customer menu</a>
          <a className="btn" style={{ background: "#25d366", color: "#08321a" }} target="_blank" rel="noreferrer"
            href={`https://wa.me/?text=${encodeURIComponent(`☕ ${shop.name}: order & pay on your phone, collect with a token.\n${url}`)}`}>
            Share on WhatsApp
          </a>
        </div>
        <QuickCards shop={shop} />
      </div>
    </div>
  );
}

export default function QrPage({ params }) {
  const { shopId } = use(params);
  return <ShopFrame shopId={shopId} page="qr">{(shop) => <QrPoster shop={shop} />}</ShopFrame>;
}
