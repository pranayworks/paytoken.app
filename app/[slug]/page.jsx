import { notFound, redirect } from "next/navigation";
import { parseSpecials } from "@/lib/waOrder";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { validSlug } from "@/lib/slug";

export const dynamic = "force-dynamic";

// Short shop links: /ravi-tea opens that shop's menu.
export default async function ShortLink({ params, searchParams }) {
  const { slug } = await params;
  const s = String(slug || "").toLowerCase();
  if (!validSlug(s)) notFound();
  let id = null;
  try {
    const { data } = await supabaseAdmin().from("shops").select("id").eq("slug", s).maybeSingle();
    id = data?.id || null;
  } catch { /* fall through to not found */ }
  if (!id) notFound();
  // Table QR codes: /ravi-tea?t=5 keeps the table number.
  const sp = await searchParams;
  const t = Number(sp?.t);
  // WhatsApp ordering links: /ravi-tea?via=wa keeps "ordered from WhatsApp" (the menu asks for a pickup time).
  const viaWa = sp?.via === "wa";
  const specials = viaWa ? parseSpecials(sp?.sp) : [];
  const wa = specials.length ? `/s/${id}?via=wa&sp=${specials.join(",")}` : `/s/${id}?via=wa`;
  redirect(Number.isInteger(t) && t >= 1 && t <= 100 ? `/s/${id}?t=${t}` : viaWa ? wa : `/s/${id}`);
}
