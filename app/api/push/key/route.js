import { NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { vapidKeys } from "@/lib/push";

export const dynamic = "force-dynamic";

// The public half of the push key, for the customer's phone to subscribe with.
export async function GET() {
  const k = await vapidKeys(supabaseAdmin()).catch(() => null);
  if (!k) return NextResponse.json({ error: "Alerts aren't set up yet" }, { status: 503 });
  return NextResponse.json({ key: k.publicKey }, { headers: { "Cache-Control": "public, max-age=3600" } });
}
