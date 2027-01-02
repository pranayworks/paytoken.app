import { notFound } from "next/navigation";
import QRCode from "qrcode";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import StepsPoster from "@/components/poster/StepsPoster";
import PrintBar from "../../[shop]/PrintBar";

export const dynamic = "force-dynamic";
export const metadata = { title: "Food court QR poster · Paytoken", robots: { index: false } };

// Printable poster for a whole food court / drive-in: ONE QR that opens every shop.
export default async function CourtPoster({ params }) {
  const { slug } = await params;
  if (!/^[a-z0-9][a-z0-9-]{1,38}[a-z0-9]$/.test(String(slug || ""))) notFound();
  let court = null, count = 0;
  try {
    const db = supabaseAdmin();
    const { data } = await db.from("food_courts").select("id, slug, name, area, active").eq("slug", slug).maybeSingle();
    court = data;
    if (court) ({ count } = await db.from("shops").select("id", { count: "exact", head: true }).eq("court_id", court.id).eq("suspended", false));
  } catch { /* not found */ }
  if (!court || !court.active) notFound();
  const base = (process.env.NEXT_PUBLIC_SITE_URL || "https://paytoken-app.vercel.app").replace(/\/+$/, "");
  const url = `${base}/c/${court.slug}`;
  const qrSvg = await QRCode.toString(url, { type: "svg", margin: 0, errorCorrectionLevel: "M", color: { dark: "#22110C", light: "#FFFFFF" } });
  const area = [court.area, count ? `${count} shops` : ""].filter(Boolean).join(" · ");
  return (
    <main className="poster-page">
      <PrintBar name={court.name} />
      <div className="poster-sheet"><StepsPoster court shopName={court.name} area={area} qrSvg={qrSvg} url={url} /></div>
    </main>
  );
}
