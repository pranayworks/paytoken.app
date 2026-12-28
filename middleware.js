import { NextResponse } from "next/server";

// The demo dashboard's shop (lib/demo.js). Anyone with the /demo link is its owner, so its server actions are
// locked here, except the ones that are part of the demo: taking orders, refunds and no-shows on test orders, stock.
const DEMO = "de300000-0000-4000-8000-000000000001";
const OPEN = [/^counter-order$/, /^reserve$/, /^stock$/, /^orders\/[0-9a-f-]{36}\/(refund|no-show)$/, /^orders\/find$/, /^waiter$/];

export function middleware(req) {
  const m = req.nextUrl.pathname.match(/^\/api\/(shops|autopay)\/([0-9a-f-]{36})(?:\/(.*))?$/i);
  if (!m || m[2].toLowerCase() !== DEMO || req.method === "GET" || req.method === "HEAD" || req.method === "OPTIONS") return NextResponse.next();
  const rest = (m[3] || "").replace(/\/+$/, "");
  if (m[1] === "shops" && OPEN.some((re) => re.test(rest))) return NextResponse.next();
  return NextResponse.json({ error: "Locked in the demo. In your own shop this works.", code: "demoLocked" }, { status: 403 });
}

export const config = { matcher: ["/api/shops/:path*", "/api/autopay/:path*"] };
