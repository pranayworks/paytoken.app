import { NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { isUuid } from "@/lib/format";

// The shop as an app on the customer's home screen: tapping the icon opens the menu with "Same as last time" on top.
export async function GET(req, { params }) {
  const { shopId } = await params;
  if (!isUuid(shopId)) return NextResponse.json({}, { status: 404 });
  const { data: shop } = await supabaseAdmin().from("shops").select("id, name").eq("id", shopId).maybeSingle();
  if (!shop) return NextResponse.json({}, { status: 404 });
  const icon = (size, purpose = "any") => ({ src: purpose === "maskable" ? "/brand/icon-maskable-512.png" : `/brand/icon-${size}.png`, sizes: `${size}x${size}`, type: "image/png", purpose });
  return NextResponse.json({
    id: `/s/${shop.id}`, name: shop.name, short_name: shop.name.slice(0, 12),
    start_url: `/s/${shop.id}?home=1`, scope: `/s/${shop.id}`, display: "standalone",
    background_color: "#FFF8F0", theme_color: "#CC1F3C",
    icons: [icon(192), icon(512), icon(512, "maskable")],
  }, { headers: { "Content-Type": "application/manifest+json", "Cache-Control": "public, max-age=3600" } });
}
