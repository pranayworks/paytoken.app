import { NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { selectCompat } from "@/lib/dbCompat";
import { isUuid } from "@/lib/format";
import { clientHash, cleanText, safeEqual } from "@/lib/secure";
import { hasFeature } from "@/lib/features";
import { slotDate, slotProblem, takesBookings, MAX_GUESTS } from "@/lib/booking";

export const dynamic = "force-dynamic";
const fail = (error, status = 400, code = "invalid") => NextResponse.json({ error, code }, { status });
const MSG = {
  badTime: "Please pick a date and time.",
  tooSoon: "Please pick a time at least 30 minutes from now.",
  tooFar: "You can book up to 30 days ahead.",
  closed: "The shop is closed at that time. Please pick another time.",
};

// POST { name, phone, guests, date: "YYYY-MM-DD", time: "HH:MM", note } — a customer asks for a table.
// It waits as "requested" until the shop confirms or declines it on the Reservations page.
export async function POST(req, { params }) {
  const { shopId } = await params;
  if (!isUuid(shopId)) return fail("Shop not found", 404, "notFound");
  const b = await req.json().catch(() => null);
  const name = cleanText(b?.name, 60);
  const phone = typeof b?.phone === "string" ? b.phone.replace(/\D/g, "") : "";
  const guests = Number(b?.guests);
  const note = cleanText(b?.note, 200).replace(/\b(?:https?:\/\/|www\.)\S*/gi, "").trim();
  if (!name) return fail("Please enter your name.", 400, "name");
  if (!/^[6-9]\d{9}$/.test(phone)) return fail("Please enter a valid 10-digit mobile number.", 400, "phone");
  if (!Number.isInteger(guests) || guests < 1 || guests > MAX_GUESTS) return fail(`Guests must be from 1 to ${MAX_GUESTS}.`, 400, "guests");

  const db = supabaseAdmin();
  const { data: shop } = await selectCompat((c) => db.from("shops").select(c).eq("id", shopId).maybeSingle(),
    "id, name, table_count, features, suspended, opens_at, closes_at, closed_days, bookings_on", ["bookings_on", "table_count"]);
  if (!shop) return fail("Shop not found", 404, "notFound");
  if (!takesBookings(shop, hasFeature(shop, "tables"))) return fail("This shop isn't taking table bookings online. Please call the shop.", 400, "off");
  const at = slotDate(b?.date, b?.time);
  const problem = slotProblem(shop, at);
  if (problem) return fail(MSG[problem], 400, problem);

  // Spam guard: one network can send 3 requests an hour, and one mobile number can have 2 waiting.
  const client = clientHash(req);
  const hourAgo = new Date(Date.now() - 3600000).toISOString();
  const { count: recent, error: cErr } = await db.from("table_reservations").select("id", { count: "exact", head: true })
    .eq("shop_id", shopId).eq("client_hash", client).gte("created_at", hourAgo);
  if (cErr) return fail("Table booking needs the latest update. Please call the shop.", 503, "notReady");
  if ((recent || 0) >= 3) return fail("You've sent a few requests already. The shop will reply soon.", 429, "tooMany");
  const { count: waiting } = await db.from("table_reservations").select("id", { count: "exact", head: true })
    .eq("shop_id", shopId).eq("phone", phone).eq("status", "requested");
  if ((waiting || 0) >= 2) return fail("You already have requests waiting. The shop will reply soon.", 429, "tooMany");

  const { data: row, error } = await db.from("table_reservations").insert({
    shop_id: shopId, name, phone, guests, reserve_at: at.toISOString(), note, status: "requested", source: "customer", client_hash: client,
  }).select("id, access_code").single();
  if (error) return fail("Could not send the request. Please try again.", 500, "failed");
  return NextResponse.json({ ok: true, id: row.id, code: row.access_code, at: at.toISOString(), guests, shopName: shop.name });
}

// GET ?id=&c= — the customer checks their request: requested, booked (confirmed), cancelled (declined)…
export async function GET(req, { params }) {
  const { shopId } = await params;
  const q = new URL(req.url).searchParams;
  const id = q.get("id") || "", code = q.get("c") || "";
  if (!isUuid(shopId) || !isUuid(id) || !code || code.length > 64) return fail("Not found", 404, "notFound");
  const db = supabaseAdmin();
  const { data: r } = await db.from("table_reservations").select("id, shop_id, status, reserve_at, guests, table_no, access_code").eq("id", id).maybeSingle();
  if (!r || r.shop_id !== shopId || !safeEqual(r.access_code || "", code)) return fail("Not found", 404, "notFound");
  return NextResponse.json({ status: r.status, at: r.reserve_at, guests: r.guests, table: r.table_no || null }, { headers: { "Cache-Control": "no-store" } });
}
