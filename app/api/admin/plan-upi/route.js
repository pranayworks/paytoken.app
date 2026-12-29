import { NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { isPlatformAdmin } from "@/lib/admin";
import { isUuid } from "@/lib/format";
import { confirmUpiClaim } from "@/lib/planPay";
import { logActivity } from "@/lib/activity";

export const dynamic = "force-dynamic";
const fail = (error, status = 400) => NextResponse.json({ error }, { status });
const VPA = /^[a-z0-9._-]{2,200}@[a-z][a-z0-9.-]{1,63}$/;

// Team only. GET → { vpa, name, claims: [...pending and last 20 decided] }
export async function GET(req) {
  if (!(await isPlatformAdmin(req))) return fail("Not allowed", 403);
  const db = supabaseAdmin();
  const { data: set } = await db.from("admin_settings").select("key, value").in("key", ["plan_upi_id", "plan_upi_name"]);
  const get = (k) => (set || []).find((r) => r.key === k)?.value || "";
  const { data: claims, error } = await db.from("plan_upi_claims").select("id, shop_id, months, amount, utr, status, created_at, decided_at, decided_by, shops(name, area)")
    .order("created_at", { ascending: false }).limit(40);
  return NextResponse.json({ vpa: get("plan_upi_id"), name: get("plan_upi_name"), ready: !error, claims: error ? [] : claims || [] }, { headers: { "Cache-Control": "no-store" } });
}

// POST { action: "settings", vpa, name } | { action: "confirm" | "reject", id }
export async function POST(req) {
  const admin = await isPlatformAdmin(req);
  if (!admin) return fail("Not allowed", 403);
  const db = supabaseAdmin();
  const b = await req.json().catch(() => ({}));
  const by = typeof admin === "object" ? admin.email || "team" : "team";
  if (b.action === "settings") {
    const vpa = String(b.vpa || "").trim().toLowerCase().replace(/\s+/g, "");
    if (vpa && !VPA.test(vpa)) return fail("That doesn't look like a UPI ID (name@bank).");
    const name = String(b.name || "").replace(/[^\p{L}\p{N} .&'-]/gu, "").trim().slice(0, 40);
    const now = new Date().toISOString();
    const { error } = await db.from("admin_settings").upsert([{ key: "plan_upi_id", value: vpa, updated_at: now }, { key: "plan_upi_name", value: name, updated_at: now }]);
    if (error) return fail("Could not save.", 500);
    await logActivity(db, admin, { action: vpa ? "Set Paytoken UPI ID for plan payments" : "Turned off UPI plan payments", type: "settings", details: vpa }).catch(() => {});
    return NextResponse.json({ ok: true, vpa, name });
  }
  if (!isUuid(b.id)) return fail("Invalid request");
  if (b.action === "confirm") {
    const r = await confirmUpiClaim(db, b.id, by);
    if (r.error) return fail(r.error, r.status || 400);
    await logActivity(db, admin, { action: "Confirmed UPI plan payment", type: "payment", id: b.id, details: "" }).catch(() => {});
    return NextResponse.json(r);
  }
  if (b.action === "reject") {
    const { data, error } = await db.from("plan_upi_claims").update({ status: "rejected", decided_at: new Date().toISOString(), decided_by: by, note: String(b.note || "").slice(0, 200) })
      .eq("id", b.id).eq("status", "pending").select("id");
    if (error) return fail("Could not save.", 500);
    if (!data?.length) return fail("Already decided.", 409);
    return NextResponse.json({ ok: true });
  }
  return fail("Invalid request");
}
