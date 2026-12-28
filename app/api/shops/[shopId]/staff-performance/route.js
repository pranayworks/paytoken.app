import { NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { isUuid } from "@/lib/format";
import { shopUser } from "@/lib/accounts";
import { selectCompat } from "@/lib/dbCompat";
import { indiaToday } from "@/lib/dates";
import { hasFeature } from "@/lib/features";
import { staffPerformance } from "@/lib/staffPerf";

export const dynamic = "force-dynamic";
const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;
const addDays = (d, n) => { const x = new Date(`${d}T12:00:00Z`); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };

// GET ?day=YYYY-MM-DD&days=1..31: orders each person marked ready / handed over, sales, speed and hours on duty.
// Owner, co-owner and manager only.
export async function GET(req, { params }) {
  const { shopId } = await params;
  if (!isUuid(shopId)) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const db = supabaseAdmin();
  const me = await shopUser(req, db, shopId, "id, name, owner_id, features");
  if (!me) return NextResponse.json({ error: "Please sign in again." }, { status: 401 });
  if (!["owner", "manager"].includes(me.role)) return NextResponse.json({ error: "Only the owner or manager can see this." }, { status: 403 });
  if (!hasFeature(me.shop, "staff")) return NextResponse.json({ error: "Staff logins aren't on this plan." }, { status: 403 });

  const q = new URL(req.url).searchParams;
  const today = indiaToday();
  const to = DAY_RE.test(q.get("day") || "") && q.get("day") <= today ? q.get("day") : today;
  const days = Math.min(31, Math.max(1, Math.floor(Number(q.get("days")) || 1)));
  const from = addDays(to, -(days - 1));

  const { data: orders, error } = await selectCompat(
    (c) => db.from("orders").select(c).eq("shop_id", shopId).gte("day", from).lte("day", to).in("status", ["paid", "handed_over"]).limit(20000),
    "id, amount, status, paid_at, ready_at, handed_over_at, ready_by, handed_by", ["ready_by", "handed_by", "ready_at", "handed_over_at"]);
  if (error) return NextResponse.json({ error: "Could not load orders." }, { status: 500 });
  const recording = (orders || []).length === 0 || "handed_by" in (orders[0] || {});

  const { data: team } = await db.from("shop_members").select("user_id, name, role").eq("shop_id", shopId).limit(200);
  let ownerName = "Owner";
  try { const { data: u } = await db.auth.admin.getUserById(me.shop.owner_id); ownerName = u?.user?.user_metadata?.name || "Owner"; } catch {}
  const people = [{ user_id: me.shop.owner_id, name: ownerName, role: "owner" }, ...(team || []).map((m) => ({ user_id: m.user_id, name: m.name, role: m.role }))];

  const { data: attendance } = await selectCompat(
    (c) => db.from("staff_attendance").select(c).eq("shop_id", shopId).gte("day", from).lte("day", to).limit(5000),
    "user_id, in_at, out_at, breaks", ["breaks"]);

  return NextResponse.json({ from, to, days, recording, ...staffPerformance({ orders: orders || [], people, attendance: attendance || [] }) });
}
