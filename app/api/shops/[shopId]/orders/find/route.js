import { NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { shopUser } from "@/lib/accounts";
import { isUuid, indiaToday, todayOrNight } from "@/lib/format";
import { confirmPayment } from "@/lib/payments";

export const dynamic = "force-dynamic";
const COLS = "id, token, amount, status, payment_mode, payment_ref, created_at, paid_at, shop_id, access_code";
const withTimeout = (p, ms) => Promise.race([p, new Promise((r) => setTimeout(() => r(false), ms))]);

// GET ?q=AB12CD (the code on the customer's screen) or ?q=30 (the amount) or the last digits of the payment ref.
// "Money cut but no token?": finds today's matching orders, asks Cashfree again for any still waiting,
// and says plainly whether the money really reached the shop.
export async function GET(req, { params }) {
  const { shopId } = await params;
  const q = (new URL(req.url).searchParams.get("q") || "").trim().toUpperCase().replace(/\s+/g, "");
  if (!isUuid(shopId) || !q || q.length > 40) return NextResponse.json({ error: "Type the code or the amount" }, { status: 400 });
  const db = supabaseAdmin();
  const me = await shopUser(req, db, shopId, "id, name, owner_id");
  if (!me) return NextResponse.json({ error: "Please sign in again." }, { status: 401 });
  const { data: all } = await db.from("orders").select(COLS).eq("shop_id", shopId).or(todayOrNight()).order("created_at", { ascending: false }).limit(600);
  // Orders still waiting for payment have no "day" yet in older databases: also look at the last 3 hours.
  const { data: waiting } = await db.from("orders").select(COLS).eq("shop_id", shopId).eq("status", "awaiting_payment").gte("created_at", new Date(Date.now() - 3 * 3600000).toISOString()).limit(200);
  const seen = new Set();
  const rows = [...(waiting || []), ...(all || [])].filter((o) => !seen.has(o.id) && seen.add(o.id));
  const isAmount = /^\d{1,5}$/.test(q);
  let hit = rows.filter((o) => o.id.replace(/-/g, "").toUpperCase().startsWith(q.replace(/-/g, ""))
    || (o.payment_ref && q.length >= 4 && String(o.payment_ref).toUpperCase().endsWith(q))
    || (isAmount && o.amount === Number(q) && Date.now() - new Date(o.created_at).getTime() < 3 * 3600000));
  hit = hit.slice(0, 12);
  // Ask the payment company again for the ones still waiting (the customer may have paid on a slow network).
  for (const o of hit.filter((x) => x.status === "awaiting_payment" && ["cashfree", "phonepe"].includes(x.payment_mode)).slice(0, 5)) {
    try { await withTimeout(confirmPayment(o), 7000); } catch {}
  }
  if (hit.length) {
    const { data: fresh } = await db.from("orders").select(COLS).in("id", hit.map((o) => o.id));
    const byId = new Map((fresh || []).map((o) => [o.id, o]));
    hit = hit.map((o) => byId.get(o.id) || o);
  }
  return NextResponse.json({
    results: hit.map((o) => ({
      code: o.id.slice(0, 6).toUpperCase(), token: o.token, amount: o.amount, status: o.status, mode: o.payment_mode,
      at: o.paid_at || o.created_at, ref: ["CASH", "TABLE", "REWARD"].includes(o.payment_ref) ? "" : o.payment_ref || "",
    })),
  }, { headers: { "Cache-Control": "no-store" } });
}
