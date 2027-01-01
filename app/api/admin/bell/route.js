import { NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { isPlatformAdmin } from "@/lib/admin";
import { indiaToday } from "@/lib/format";

export const dynamic = "force-dynamic";

// The team's bell: everything waiting for someone. Each item stays until it is dealt with
// (lead no longer "new", verification decided, Help ticket closed, follow-up done or moved).
export async function GET(req) {
  if (!(await isPlatformAdmin(req))) return NextResponse.json({ error: "Only the Paytoken team" }, { status: 403 });
  const db = supabaseAdmin();
  const today = indiaToday();
  const safe = async (p) => { try { const r = await p; return r.error ? [] : r.data || []; } catch { return []; } };
  const [leads, kyc, help, follow, visits] = await Promise.all([
    safe(db.from("leads").select("id, name, shop_name, area, source, created_at").eq("status", "new").order("created_at", { ascending: false }).limit(30)),
    safe(db.from("shop_kyc").select("shop_id, owner_name, submitted_at, shops(name)").eq("status", "pending").order("submitted_at", { ascending: false }).limit(30)),
    safe(db.from("help_requests").select("id, name, topic, message, created_at, shops(name)").eq("status", "open").order("created_at", { ascending: false }).limit(30)),
    safe(db.from("prospects").select("id, shop_name, area, next_follow_up, status").lte("next_follow_up", today).not("status", "in", "(won,lost)").order("next_follow_up", { ascending: true }).limit(30)),
    safe(db.from("prospect_visits").select("id, visited_on, note, created_at, prospects(shop_name)").gte("visited_on", today).order("created_at", { ascending: false }).limit(10)),
  ]);
  const items = [
    ...leads.map((l) => ({ id: `lead-${l.id}`, kind: "lead", at: l.created_at, url: "/admin/leads",
      title: l.source === "referral" ? "New referral" : "New demo request", text: [l.shop_name, l.name, l.area].filter(Boolean).join(" · ") })),
    ...kyc.map((k) => ({ id: `kyc-${k.shop_id}`, kind: "kyc", at: k.submitted_at, url: "/admin/clients?filter=kyc",
      title: "Owner verification to check", text: [k.shops?.name, k.owner_name].filter(Boolean).join(" · ") })),
    ...help.map((h) => ({ id: `help-${h.id}`, kind: "help", at: h.created_at, url: "/admin/help",
      title: "Help ticket", text: [h.shops?.name || h.name, String(h.message || "").slice(0, 80)].filter(Boolean).join(" · ") })),
    ...follow.map((p) => ({ id: `follow-${p.id}`, kind: "follow", at: `${p.next_follow_up}T03:30:00Z`, url: "/admin/visits",
      title: p.next_follow_up < today ? "Follow-up overdue" : "Follow-up today", text: [p.shop_name, p.area].filter(Boolean).join(" · ") })),
    ...visits.map((v) => ({ id: `visit-${v.id}`, kind: "visit", at: v.created_at, url: "/admin/visits", info: true,
      title: "Field visit logged today", text: [v.prospects?.shop_name, String(v.note || "").slice(0, 60)].filter(Boolean).join(" · ") })),
  ].sort((a, b) => String(b.at || "").localeCompare(String(a.at || "")));
  return NextResponse.json({ today, items, count: items.filter((i) => !i.info).length }, { headers: { "Cache-Control": "no-store" } });
}
