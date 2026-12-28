import { notFound } from "next/navigation";
import QRCode from "qrcode";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { isUuid, rupees } from "@/lib/format";
import PrintBar from "../PrintBar";

export const dynamic = "force-dynamic";
export const metadata = { title: "Quick-pay QR cards · Paytoken", robots: { index: false } };

// "Tea QR": one QR per bestseller. Scanning it pays for that item straight away (scan → UPI PIN → token).
// /poster/<shop id>/quick?items=<id>,<id>…  (up to 6; without ?items, the shop's first 4 orderable items)
export default async function QuickCards({ params, searchParams }) {
  const { shop: id } = await params;
  const { items: pick } = await searchParams;
  if (!isUuid(id)) notFound();
  const db = supabaseAdmin();
  const { data: shop } = await db.from("shops").select("id, name").eq("id", id).maybeSingle();
  if (!shop) notFound();
  if (shop.id === "de300000-0000-4000-8000-000000000001") notFound(); // the demo shop: posters are locked
  const { data: menu } = await db.from("menu_items").select("id, name, price, available, counter_only, sort_order").eq("shop_id", id).order("sort_order");
  const ids = String(pick || "").split(",").filter(isUuid).slice(0, 6);
  const ok = (menu || []).filter((m) => m.available && !m.counter_only && m.price > 0);
  const chosen = ids.length ? ids.map((x) => ok.find((m) => m.id === x)).filter(Boolean) : ok.slice(0, 4);
  const base = (process.env.NEXT_PUBLIC_SITE_URL || "https://paytoken-app.vercel.app").replace(/\/+$/, "");
  const cards = await Promise.all(chosen.map(async (m) => ({
    ...m, svg: await QRCode.toString(`${base}/s/${shop.id}?pay=${m.id}`, { type: "svg", margin: 0, errorCorrectionLevel: "M", color: { dark: "#22110C", light: "#FFFFFF" } }),
  })));
  return (
    <main className="poster-page">
      <PrintBar name={`${shop.name}: quick-pay cards`} />
      <div className="quick-sheet">
        {cards.length === 0 && <p>No items to show. Add items to the menu first.</p>}
        {cards.map((c) => (
          <div key={c.id} className="quick-card">
            <div className="quick-shop">{shop.name}</div>
            <div className="quick-name">{c.name}</div>
            <div className="quick-price">{rupees(c.price)}</div>
            <div className="quick-qr" dangerouslySetInnerHTML={{ __html: c.svg }} />
            <div className="quick-how">Scan → pay → get your token</div>
            <div className="quick-te">స్కాన్ → పే → టోకెన్ · स्कैन → पे → टोकन</div>
            <div className="quick-by">by Paytoken</div>
          </div>
        ))}
      </div>
    </main>
  );
}
