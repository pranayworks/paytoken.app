import { NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { ensureDemo, demoSignIn, DEMO_DASH_SHOP_ID } from "@/lib/demo";
import { clientHash } from "@/lib/secure";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

// Best effort per server: one phone can open the demo at most 20 times in 10 minutes.
const hits = new Map();
function tooMany(key) {
  const now = Date.now();
  const list = (hits.get(key) || []).filter((t) => now - t < 600000);
  list.push(now);
  hits.set(key, list);
  if (hits.size > 5000) hits.clear();
  return list.length > 20;
}

// POST — opens the demo dashboard: makes sure the sample shop is there (rebuilt every few hours) and returns
// a one-time sign-in code for the shared demo login. The browser turns the code into a session.
export async function POST(req) {
  if (tooMany(clientHash(req))) return NextResponse.json({ error: "Too many tries. Please wait a few minutes." }, { status: 429 });
  try {
    const db = supabaseAdmin();
    await ensureDemo(db);
    const tokenHash = await demoSignIn(db);
    return NextResponse.json({ tokenHash, shopId: DEMO_DASH_SHOP_ID }, { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    console.error("demo", e?.message);
    return NextResponse.json({ error: "The demo couldn't open right now. Please try again in a minute." }, { status: 503 });
  }
}
