import { notFound } from "next/navigation";
import QRCode from "qrcode";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { validSlug } from "@/lib/slug";
import { isUuid } from "@/lib/format";
import TokenPoster from "@/components/poster/TokenPoster";
import PrintBar from "./PrintBar";
import { igHandle } from "@/lib/site";

export const dynamic = "force-dynamic";
export const metadata = { title: "QR poster · Paytoken", robots: { index: false } };

// Printable counter poster for a shop: /poster/<short link or shop id>. Only public things are shown
// (shop name, area, menu link), the same as the QR itself would reveal.
export default async function PosterPage({ params }) {
  const { shop: key } = await params;
  const k = String(key || "").toLowerCase();
  const base = (process.env.NEXT_PUBLIC_SITE_URL || "https://paytoken-app.vercel.app").replace(/\/+$/, "");
  // Paytoken's own marketing poster: /poster/paytoken → QR opens the website (tagged so leads show where they came from).
  if (k === "paytoken") {
    const url = `${base}/?ref=poster`;
    const qrSvg = await QRCode.toString(url, { type: "svg", margin: 0, errorCorrectionLevel: "M", color: { dark: "#22110C", light: "#FFFFFF" } });
    return (
      <main className="poster-page">
        <PrintBar name="Paytoken (marketing)" />
        <div className="poster-sheet"><TokenPoster variant="business" shopName="Paytoken" area="QR ordering for tea stalls & small shops" qrSvg={qrSvg} url={base} /></div>
      </main>
    );
  }
  let shop = null;
  try {
    const find = (cols) => { const q = supabaseAdmin().from("shops").select(cols); return (isUuid(k) ? q.eq("id", k) : validSlug(k) ? q.eq("slug", k) : q.eq("id", "00000000-0000-0000-0000-000000000000")).maybeSingle(); };
    let { data, error } = await find("id, name, area, slug, instagram");
    if (error) ({ data } = await find("id, name, area, slug")); // before database update 039
    shop = data;
  } catch { /* not found */ }
  if (!shop) notFound();
  if (shop.id === "de300000-0000-4000-8000-000000000001") notFound(); // the demo shop: posters are locked
  const url = shop.slug ? `${base}/${shop.slug}` : `${base}/s/${shop.id}`;
  const qrSvg = await QRCode.toString(url, { type: "svg", margin: 0, errorCorrectionLevel: "M", color: { dark: "#22110C", light: "#FFFFFF" } });
  return (
    <main className="poster-page">
      <PrintBar name={shop.name} />
      <div className="poster-sheet"><TokenPoster shopName={shop.name} area={shop.area} qrSvg={qrSvg} url={url} shopInstagram={igHandle(shop.instagram)} /></div>
    </main>
  );
}
