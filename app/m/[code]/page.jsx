import { notFound, redirect } from "next/navigation";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { codeRange, parseSpecials } from "@/lib/waOrder";

export const dynamic = "force-dynamic";

// Short WhatsApp menu link for shops without a short name: /m/<first 8 characters of the shop id>.
// Always opens the menu in "ordered from WhatsApp" mode (asks for a pickup time). /m/<code>?sp=… keeps today's special.
export default async function WhatsAppMenuLink({ params, searchParams }) {
  const { code } = await params;
  const hex = String(code || "").toLowerCase();
  if (!/^[0-9a-f]{8}$/.test(hex)) notFound();
  const [lo, hi] = codeRange(hex);
  let id = null;
  try {
    const { data } = await supabaseAdmin().from("shops").select("id").gte("id", lo).lte("id", hi).limit(2);
    if (data?.length === 1) id = data[0].id; // two shops sharing a code is ~1 in 4 billion: then refuse rather than guess
  } catch { /* fall through to not found */ }
  if (!id) notFound();
  const specials = parseSpecials((await searchParams)?.sp);
  redirect(specials.length ? `/s/${id}?via=wa&sp=${specials.join(",")}` : `/s/${id}?via=wa`);
}
