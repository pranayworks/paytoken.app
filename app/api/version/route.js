import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

// The version that is live right now. Screens left open all day compare it with their own and refresh.
export function GET() {
  return NextResponse.json({ v: process.env.VERCEL_GIT_COMMIT_SHA || "dev" }, { headers: { "Cache-Control": "no-store" } });
}
