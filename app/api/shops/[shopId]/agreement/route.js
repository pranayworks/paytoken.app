import { NextResponse } from "next/server";
import { limit } from "@/lib/rateLimit";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { isUuid } from "@/lib/format";
import { cleanText } from "@/lib/secure";
import { AGREEMENT_VERSION, planSummary } from "@/lib/agreement";
import { logActivity } from "@/lib/activity";

export const dynamic = "force-dynamic";

const fail = (error, status = 400) => NextResponse.json({ error }, { status });
const tableMissing = (e) => /agreement_acceptances|relation .* does not exist|schema cache/i.test(String(e?.message || ""));

// The signed-in owner of this shop (their login token proves who they are), or null.
async function ownerOf(req, shopId) {
  const token = (req.headers.get("authorization") || "").replace(/^Bearer\s+/i, "");
  if (!token || token.length > 4096 || !isUuid(shopId)) return null;
  const db = supabaseAdmin();
  const { data, error } = await db.auth.getUser(token);
  if (error || !data?.user?.id) return null;
  const { data: shop } = await db.from("shops").select("id, name, owner_id, plan_name, plan_amount, billing_cycle, split_percent").eq("id", shopId).maybeSingle();
  if (!shop || shop.owner_id !== data.user.id) return null;
  return { db, user: data.user, shop };
}

// Has this owner accepted the current agreement?
export async function GET(req, { params }) {
  const { shopId } = await params;
  const me = await ownerOf(req, shopId);
  if (!me) return fail("Not allowed", 403);
  const { data, error } = await me.db.from("agreement_acceptances").select("version, signer_name, accepted_at")
    .eq("shop_id", shopId).eq("version", AGREEMENT_VERSION).maybeSingle();
  // Database update not run yet: never lock the owner out.
  if (error) return NextResponse.json({ needed: false, version: AGREEMENT_VERSION, setup: tableMissing(error) ? "missing" : "error" });
  return NextResponse.json({ needed: !data, version: AGREEMENT_VERSION, accepted: data || null });
}

// "I agree": saves who agreed, when, to which version and which plan.
export async function POST(req, { params }) {
  const limited = await limit(supabaseAdmin(), req, "agreement", { max: 10, windowSec: 3600 });
  if (limited) return limited;
  const { shopId } = await params;
  const me = await ownerOf(req, shopId);
  if (!me) return fail("Not allowed", 403);
  const b = await req.json().catch(() => null);
  if (!b || b.agree !== true) return fail("Please tick the box to agree");
  if (b.version !== AGREEMENT_VERSION) return fail("The agreement was updated. Please reload the page and read it again.", 409);
  const name = cleanText(b.name, 80);
  if (name.length < 2) return fail("Please type your full name");
  const { data: had } = await me.db.from("agreement_acceptances").select("id").eq("shop_id", shopId).eq("version", AGREEMENT_VERSION).maybeSingle();
  if (had) return NextResponse.json({ ok: true });
  const row = {
    shop_id: shopId, user_id: me.user.id, user_email: String(me.user.email || "").slice(0, 200), version: AGREEMENT_VERSION,
    signer_name: name, plan_summary: planSummary(me.shop).slice(0, 200), user_agent: String(req.headers.get("user-agent") || "").slice(0, 300),
  };
  const { error } = await me.db.from("agreement_acceptances").insert(row);
  if (error && !/duplicate|unique/i.test(error.message || "")) return fail(tableMissing(error) ? "Agreement can't be saved yet. Please tell Paytoken." : "Could not save. Please try again.", 500);
  await logActivity(me.db, { id: me.user.id, email: me.user.email }, { action: "Accepted shop agreement", type: "client", id: shopId, name: me.shop.name, details: `${name} · version ${AGREEMENT_VERSION}` });
  return NextResponse.json({ ok: true });
}
