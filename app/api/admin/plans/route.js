import { NextResponse } from "next/server";
import { limit } from "@/lib/rateLimit";
import { revalidatePath } from "next/cache";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { isPlatformAdmin } from "@/lib/admin";
import { isUuid } from "@/lib/format";
import { logActivity } from "@/lib/activity";
import { getPlans } from "@/lib/plansData";
import { cleanPlan } from "@/lib/plans";
import { writeCompat } from "@/lib/dbCompat";
import { FEATURES, cleanFeatures } from "@/lib/features";

const featureNames = (list) => (list || []).map((k) => FEATURES[k]?.label.split(" (")[0] || k).join(", ") || "core only";

export const dynamic = "force-dynamic";
const fail = (message, status = 400) => NextResponse.json({ error: message }, { status });
const refreshSite = () => { try { revalidatePath("/pricing"); revalidatePath("/"); } catch { /* outside a request in tests */ } };
const money = (v) => (v === null ? "no price" : `₹${v}`);

// Plans & pricing for the team console. Every plan change also updates the website's pricing page.
export async function GET(req) {
  if (!(await isPlatformAdmin(req))) return fail("Not allowed", 403);
  const { plans, fromDatabase } = await getPlans();
  return NextResponse.json({ plans, fromDatabase });
}

export async function POST(req) {
  const limited = await limit(supabaseAdmin(), req, "adminplans", { max: 100, windowSec: 3600 });
  if (limited) return limited;
  const actor = await isPlatformAdmin(req);
  if (!actor) return fail("Not allowed", 403);
  const b = await req.json().catch(() => null);
  if (!b || typeof b.action !== "string") return fail("Invalid request");
  const db = supabaseAdmin();
  const now = new Date().toISOString();
  const needTable = (error) => /unlocks_check/.test(error?.message || "") ? fail("Run the latest database update in Supabase (paytoken-update-021-new-features.sql) to use Table ordering and Order for later.") : fail(error?.code === "42P01" || /plans/.test(error?.message || "") && /does not exist/.test(error?.message || "")
    ? "Run the latest database update in Supabase first, then try again." : "Could not save", 500);

  if (b.action === "create") {
    const { plan, error: bad } = cleanPlan(b.plan);
    if (bad) return fail(bad);
    const { data: last } = await db.from("plans").select("sort").order("sort", { ascending: false }).limit(1).maybeSingle();
    const { data, error } = await writeCompat((row) => db.from("plans").insert(row).select("id").single(), { ...plan, active: true, sort: (last?.sort || 0) + 1 }, ["unlocks"]);
    if (error) return error.code === "23505" ? fail("A plan with this name already exists") : needTable(error);
    await logActivity(db, actor, { action: "Added plan", type: "plan", id: data.id, name: plan.name, details: `${money(plan.monthly_price)}/month, ${money(plan.yearly_price)}/year` });
    refreshSite();
    return NextResponse.json({ ok: true, id: data.id });
  }

  if (!isUuid(b.id)) return fail("Invalid plan");
  const { data: cur } = await db.from("plans").select("*").eq("id", b.id).maybeSingle();
  if (!cur) return fail("Plan not found", 404);

  if (b.action === "update") {
    const { plan, error: bad } = cleanPlan({ ...b.plan, key: cur.key, sort: cur.sort });
    if (bad) return fail(bad);
    const { error } = await writeCompat((row) => db.from("plans").update(row).eq("id", cur.id), { ...plan, updated_at: now }, ["unlocks"]);
    if (error) return needTable(error);
    // Shops on this plan get the new features straight away.
    const unlocksChanged = Array.isArray(cur.unlocks) && cur.unlocks.join() !== plan.unlocks.join();
    let shopsUpdated = 0;
    if (unlocksChanged) {
      // Features added to the plan are added to its shops, removed ones are removed; extras ticked for one shop stay.
      const added = plan.unlocks.filter((k) => !cur.unlocks.includes(k));
      const removed = cur.unlocks.filter((k) => !plan.unlocks.includes(k));
      const { data: onPlan } = await db.from("shops").select("id, features").eq("plan_key", cur.key);
      for (const sh of onPlan || []) {
        const had = Array.isArray(sh.features) ? sh.features : cur.unlocks;
        const next = cleanFeatures([...had.filter((k) => !removed.includes(k)), ...added]);
        await db.from("shops").update({ features: next }).eq("id", sh.id);
        shopsUpdated += 1;
      }
    }
    const changes = [
      cur.monthly_price !== plan.monthly_price && `monthly ${money(cur.monthly_price)} → ${money(plan.monthly_price)}`,
      cur.yearly_price !== plan.yearly_price && `yearly ${money(cur.yearly_price)} → ${money(plan.yearly_price)}`,
      cur.setup_fee !== plan.setup_fee && `setup ${money(cur.setup_fee)} → ${money(plan.setup_fee)}`,
      cur.show_on_website !== plan.show_on_website && (plan.show_on_website ? "shown on website" : "hidden from website"),
      cur.name !== plan.name && `renamed from ${cur.name}`,
      unlocksChanged && `features: ${featureNames(cur.unlocks)} → ${featureNames(plan.unlocks)}${shopsUpdated ? ` (${shopsUpdated} shop${shopsUpdated === 1 ? "" : "s"} updated)` : ""}`,
    ].filter(Boolean).join("; ");
    await logActivity(db, actor, { action: "Edited plan", type: "plan", id: cur.id, name: plan.name, details: changes });
    refreshSite();
    return NextResponse.json({ ok: true, shopsUpdated });
  }

  if (b.action === "archive" || b.action === "restore") {
    const active = b.action === "restore";
    const { error } = await db.from("plans").update({ active, updated_at: now }).eq("id", cur.id);
    if (error) return needTable(error);
    await logActivity(db, actor, { action: active ? "Restored plan" : "Archived plan", type: "plan", id: cur.id, name: cur.name });
    refreshSite();
    return NextResponse.json({ ok: true });
  }

  if (b.action === "move") {
    const dir = b.dir === "up" ? -1 : 1;
    const { data: all } = await db.from("plans").select("id, sort").order("sort").order("created_at");
    const list = all || [];
    const i = list.findIndex((p) => p.id === cur.id);
    const j = i + dir;
    if (i < 0 || j < 0 || j >= list.length) return NextResponse.json({ ok: true });
    [list[i], list[j]] = [list[j], list[i]];
    for (let k = 0; k < list.length; k++) await db.from("plans").update({ sort: k + 1 }).eq("id", list[k].id);
    refreshSite();
    return NextResponse.json({ ok: true });
  }

  return fail("Unknown action");
}
