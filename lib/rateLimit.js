import "server-only";
import { NextResponse } from "next/server";
import { clientHash } from "@/lib/secure";

// Shared rate limit (database function rate_hit, update 032). Returns null when allowed, or a 429 response.
// who: a login id, or null to use a one-way hash of the caller's IP. Before update 032 is run it allows everything,
// so the site never breaks because of it.
export async function limit(db, req, what, { max, windowSec, who = null }) {
  const key = `${what}:${who || "ip:" + clientHash(req)}`;
  try {
    const { data, error } = await db.rpc("rate_hit", { p_key: key, p_max: max, p_window_sec: windowSec });
    if (error || data !== false) return null;
  } catch {
    return null;
  }
  return NextResponse.json({ error: "Too many tries. Please wait a few minutes and try again.", code: "tooMany" }, { status: 429, headers: { "Retry-After": String(Math.min(windowSec, 600)) } });
}
