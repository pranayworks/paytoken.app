import { NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { clientHash, cleanText } from "@/lib/secure";
import { isPlatformAdmin } from "@/lib/admin";
import { isUuid } from "@/lib/format";
import { sendTeamEmail } from "@/lib/teamEmail";
import { logoImg } from "@/lib/leadEmail";
import { phoneOf } from "@/lib/staffLogin";
import { TOPICS as T } from "@/lib/help";
import { teamPush } from "@/lib/teamPush";

const TOPICS = Object.fromEntries(Object.entries(T).map(([k, v]) => [k, v[0]]));

export const dynamic = "force-dynamic";
const fail = (error, status = 400) => NextResponse.json({ error }, { status });
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const site = () => (process.env.NEXT_PUBLIC_SITE_URL || "https://paytoken-app.vercel.app").replace(/\/+$/, "");
const WHO = { customer: "Customer", owner: "Shop owner", staff: "Staff", visitor: "Website visitor" };

// Who is asking, from their login (if any): owner or staff of the shop.
async function whoIs(req, db, shopId) {
  const token = (req.headers.get("authorization") || "").replace(/^Bearer\s+/i, "");
  if (!token || token.length > 4096) return null;
  const { data } = await db.auth.getUser(token);
  const u = data?.user;
  if (!u?.id) return null;
  let role = "", shop = null;
  if (shopId) {
    const { data: s } = await db.from("shops").select("id, name, owner_id, owner_phone").eq("id", shopId).maybeSingle();
    if (s) {
      shop = s;
      if (s.owner_id === u.id) role = "owner";
      else {
        const { data: m } = await db.from("shop_members").select("role, name").eq("shop_id", shopId).eq("user_id", u.id).maybeSingle();
        if (m) role = "staff";
      }
    }
  }
  return { user: u, role, shop };
}

// POST: anyone sends a problem. Saved, then emailed to the team. Max 5 an hour from one device.
export async function POST(req) {
  const b = await req.json().catch(() => null);
  if (!b) return fail("Invalid request");
  if (b.website) return NextResponse.json({ ok: true }); // honeypot
  const message = cleanText(b.message, 2000);
  if (message.length < 5) return fail("Please write a few words about the problem.");
  const db = supabaseAdmin();
  const ip = clientHash(req);
  const { count, error: cErr } = await db.from("help_requests").select("id", { count: "exact", head: true }).eq("ip_hash", ip).gte("created_at", new Date(Date.now() - 3600000).toISOString());
  if (cErr) return fail("Help isn't set up yet. Please WhatsApp us.", 503);
  if ((count || 0) >= 5) return fail("You've sent a few messages already. We'll reply soon, or WhatsApp us.", 429);

  const shopId = isUuid(b.shopId) ? b.shopId : null;
  const me = await whoIs(req, db, shopId);
  let shop = me?.shop || null;
  if (!shop && shopId) ({ data: shop } = await db.from("shops").select("id, name, owner_id, owner_phone").eq("id", shopId).maybeSingle());
  const who = me?.role || (b.who === "customer" && shopId ? "customer" : "visitor");
  const phone = String(b.phone || "").replace(/\D/g, "").slice(-10) || phoneOf(me?.user?.email || "");
  const row = {
    who, shop_id: shop?.id || null, order_id: isUuid(b.orderId) ? b.orderId : null, user_id: me?.user?.id || null,
    name: cleanText(b.name, 80), phone, email: me?.user?.email && !phoneOf(me.user.email) ? me.user.email : cleanText(b.email, 200),
    topic: TOPICS[b.topic] ? b.topic : "other", status: "open", message, page: cleanText(b.page, 300), device: cleanText(req.headers.get("user-agent"), 300), ip_hash: ip,
  };
  const { data: saved, error } = await db.from("help_requests").insert(row).select("id, created_at").single();
  if (error) return fail("Could not send. Please try again, or WhatsApp us.", 500);

  const lines = [
    ["From", `${WHO[who]}${row.name ? ` · ${row.name}` : ""}`], ["Shop", shop?.name || "—"], ["Mobile", row.phone || "—"], ["Email", row.email || "—"],
    ["Topic", TOPICS[row.topic]], ["Order", row.order_id || "—"], ["Page", row.page || "—"], ["Phone/browser", row.device.slice(0, 120) || "—"],
  ];
  const wa = row.phone ? `https://wa.me/91${row.phone}?text=${encodeURIComponent(`Hi${row.name ? ` ${row.name}` : ""}, this is Paytoken about your message: "${message.slice(0, 80)}"`)}` : "";
  const html = `<div style="font-family:Arial,sans-serif;max-width:640px;margin:auto"><div style="background:#E8344F;padding:14px 16px;border-radius:10px 10px 0 0">${logoImg()}</div>
    <h2 style="margin:12px 0;color:#b91c1c">🆘 ${esc(TOPICS[row.topic])}: ${esc(shop?.name || WHO[who])}</h2>
    <p style="font-size:16px;white-space:pre-wrap;background:#fff8f5;padding:12px 14px;border-radius:10px;margin:0 0 12px">${esc(message)}</p>
    <table style="border-collapse:collapse;font-size:14px">${lines.map(([k, v]) => `<tr><td style="padding:4px 12px 4px 0;color:#666">${k}</td><td style="padding:4px 0"><b>${esc(v)}</b></td></tr>`).join("")}</table>
    <p>${wa ? `<a href="${esc(wa)}" style="display:inline-block;background:#25d366;color:#08321a;text-decoration:none;font-weight:700;padding:10px 16px;border-radius:8px;margin-right:6px">Reply on WhatsApp</a>` : ""}
    <a href="${site()}/admin/help" style="display:inline-block;background:#CC1F3C;color:#fff;text-decoration:none;font-weight:700;padding:10px 16px;border-radius:8px">Open in admin</a></p></div>`;
  const emailed = await sendTeamEmail({ subject: `🆘 Help: ${TOPICS[row.topic]} · ${shop?.name || WHO[who]}`, html, key: `help-${saved.id}` }).catch(() => false);
  await teamPush(db, { title: `🆘 Help: ${TOPICS[row.topic]}`, body: `${shop?.name || WHO[who]}: ${message.slice(0, 120)}`, url: "/admin/help", tag: `help-${saved.id}` });
  return NextResponse.json({ ok: true, id: saved.id, emailed: !!emailed });
}

// GET (team): latest requests. ?status=open|solved|all
export async function GET(req) {
  if (!(await isPlatformAdmin(req))) return fail("Only the Paytoken team can see this", 403);
  const st = new URL(req.url).searchParams.get("status") || "open";
  const db = supabaseAdmin();
  let q = db.from("help_requests").select("*").order("created_at", { ascending: false }).limit(300);
  if (st !== "all") q = q.eq("status", st === "solved" ? "solved" : "open");
  const { data, error } = await q;
  if (error) return NextResponse.json({ requests: [], setup: "missing" });
  const ids = [...new Set((data || []).map((r) => r.shop_id).filter(Boolean))];
  const { data: shops } = ids.length ? await db.from("shops").select("id, name, owner_phone").in("id", ids) : { data: [] };
  const byId = Object.fromEntries((shops || []).map((s) => [s.id, s]));
  const { count: open } = await db.from("help_requests").select("id", { count: "exact", head: true }).eq("status", "open");
  return NextResponse.json({ requests: (data || []).map((r) => ({ ...r, shop_name: byId[r.shop_id]?.name || "", topic_label: TOPICS[r.topic] || r.topic })), open: open || 0 });
}

// PATCH (team): { id, status: "solved" | "open", note }
export async function PATCH(req) {
  if (!(await isPlatformAdmin(req))) return fail("Only the Paytoken team can do this", 403);
  const b = await req.json().catch(() => ({}));
  if (!isUuid(b.id)) return fail("Invalid request");
  const patch = {};
  if (b.status === "solved" || b.status === "open") Object.assign(patch, { status: b.status, solved_at: b.status === "solved" ? new Date().toISOString() : null });
  if (typeof b.note === "string") patch.team_note = cleanText(b.note, 1000);
  const { error } = await supabaseAdmin().from("help_requests").update(patch).eq("id", b.id);
  if (error) return fail("Could not save", 500);
  return NextResponse.json({ ok: true });
}
