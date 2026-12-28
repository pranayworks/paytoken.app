// The demo dashboard: one sample shop that anyone with the /demo link can open as its owner, to see the whole
// owner side with real-looking data. Settings, staff, payments and posters are locked (database update 052 and
// middleware.js); orders, menu edits and stock work. The sample data is rebuilt every few hours.
import { randomBytes } from "node:crypto";
import { FEATURE_KEYS } from "@/lib/features";

export const DEMO_DASH_SHOP_ID = "de300000-0000-4000-8000-000000000001";
export const DEMO_EMAIL = "demo-owner@paytoken.app";
export const DEMO_RESET_HOURS = 6;
const SETTING = "demo_dashboard";

const MENU = [
  ["Tea", "Tea", 12, "veg"], ["Ginger tea", "Tea", 15, "veg"], ["Elaichi tea", "Tea", 15, "veg"], ["Lemon tea", "Tea", 15, "veg"],
  ["Filter coffee", "Coffee", 20, "veg"], ["Bournvita", "Coffee", 25, "veg"], ["Osmania biscuit (2)", "Snacks", 10, "veg"],
  ["Samosa", "Snacks", 15, "veg"], ["Onion samosa (4)", "Snacks", 20, "veg"], ["Veg puff", "Snacks", 20, "veg"], ["Egg puff", "Snacks", 25, "egg"],
  ["Mirchi bajji", "Snacks", 30, "veg"], ["Idli (2)", "Tiffin", 30, "veg"], ["Vada (2)", "Tiffin", 35, "veg"], ["Plain dosa", "Tiffin", 40, "veg"],
  ["Masala dosa", "Tiffin", 55, "veg"], ["Upma", "Tiffin", 35, "veg"], ["Water bottle", "Cold drinks", 20, "veg"], ["Thums Up 250 ml", "Cold drinks", 20, "veg"],
  ["Lassi", "Cold drinks", 40, "veg"],
];
// How popular each item is (bigger = ordered more often).
const WEIGHT = [30, 10, 9, 5, 12, 3, 14, 12, 6, 6, 4, 5, 8, 6, 5, 7, 4, 6, 4, 4];
const STAFF = [
  { phone: "9000000101", name: "Ramesh", role: "cashier" },
  { phone: "9000000102", name: "Suresh", role: "waiter" },
  { phone: "9000000103", name: "Lakshmi", role: "kitchen" },
  { phone: "9000000104", name: "Kiran", role: "manager" },
];

// India date (YYYY-MM-DD) n days from today, and a UTC time for an India clock time on that day.
const indiaDay = (n = 0) => new Date(Date.now() + 5.5 * 3600000 + n * 86400000).toISOString().slice(0, 10);
const atIndia = (day, min) => new Date(Date.parse(`${day}T00:00:00+05:30`) + min * 60000);

// Small seeded random, so every rebuild looks alike but not the same as yesterday's.
function rng(seed) {
  let s = seed >>> 0;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
}
const pickWeighted = (r, weights) => {
  const total = weights.reduce((a, b) => a + b, 0);
  let x = r() * total;
  for (let i = 0; i < weights.length; i++) if ((x -= weights[i]) < 0) return i;
  return weights.length - 1;
};
// Busy hours for a tea stall: morning and evening rush.
const HOURS = [[6, 2], [7, 7], [8, 9], [9, 7], [10, 4], [11, 3], [12, 3], [13, 3], [14, 2], [15, 3], [16, 6], [17, 9], [18, 8], [19, 6], [20, 4], [21, 2]];

async function getSetting(db) {
  const { data } = await db.from("admin_settings").select("value").eq("key", SETTING).maybeSingle();
  try { return JSON.parse(data?.value || "{}") || {}; } catch { return {}; }
}
const saveSetting = (db, v) => db.from("admin_settings").upsert({ key: SETTING, value: JSON.stringify(v), updated_at: new Date().toISOString() });

// A login that exists (made now if needed). Returns its id.
async function ensureUser(db, email, name, knownId) {
  if (knownId) {
    const { data } = await db.auth.admin.getUserById(knownId);
    if (data?.user?.email === email) return knownId;
  }
  const { data, error } = await db.auth.admin.createUser({
    email, email_confirm: true, password: randomBytes(24).toString("base64url"), user_metadata: { name },
  });
  if (data?.user?.id) return data.user.id;
  // Already there: find it.
  for (let page = 1; page <= 20; page++) {
    const { data: list } = await db.auth.admin.listUsers({ page, perPage: 200 });
    const hit = list?.users?.find((u) => (u.email || "").toLowerCase() === email);
    if (hit) return hit.id;
    if (!list?.users?.length || list.users.length < 200) break;
  }
  throw new Error(`Demo login could not be made: ${error?.message || "unknown"}`);
}

// Makes sure the demo shop and login exist, and rebuilds the sample data when it is older than a few hours.
// Returns { userId, shopId, reset }.
export async function ensureDemo(db, { force = false } = {}) {
  const set = await getSetting(db);
  const userId = await ensureUser(db, DEMO_EMAIL, "Demo owner", set.userId);
  const staffIds = [];
  for (let i = 0; i < STAFF.length; i++) staffIds.push(await ensureUser(db, `${STAFF[i].phone}@staff.paytoken.app`, STAFF[i].name, set.staffIds?.[i]));

  const paidUntil = indiaDay(365);
  const shopRow = {
    id: DEMO_DASH_SHOP_ID, owner_id: userId, name: "Sri Lakshmi Tea Stall (Demo)", area: "Madhapur, Hyderabad",
    payment_mode: "test", accepting_orders: true, allow_cash: true, suspended: false, is_demo: true,
    features: FEATURE_KEYS, plan_name: "Pro", plan_amount: 0, billing_cycle: "monthly", paid_until: paidUntil,
    opens_at: "00:00", closes_at: "23:59", closed_days: [], table_count: 6, summary_phone: "",
    bill_name: "Sri Lakshmi Tea Stall", bill_address: "Madhapur, Hyderabad", loyalty_every: 10, loyalty_cap: 20,
  };
  const { data: shop } = await db.from("shops").select("id, owner_id").eq("id", DEMO_DASH_SHOP_ID).maybeSingle();
  if (!shop) {
    const { error } = await db.from("shops").insert(shopRow);
    if (error) throw new Error(`Demo shop could not be made: ${error.message}`);
  } else {
    const { error } = await db.from("shops").update(shopRow).eq("id", DEMO_DASH_SHOP_ID);
    if (error) throw new Error(`Demo shop could not be updated: ${error.message}`);
  }

  const old = !set.resetAt || Date.now() - Date.parse(set.resetAt) > DEMO_RESET_HOURS * 3600000;
  const reset = force || !shop || old || set.userId !== userId;
  if (reset) await rebuild(db, staffIds);
  await topUpLive(db).catch((e) => console.error("demo live orders", e?.message));
  await saveSetting(db, { userId, staffIds, resetAt: reset ? new Date().toISOString() : set.resetAt });
  return { userId, shopId: DEMO_DASH_SHOP_ID, reset };
}

// Sample data: menu, staff, 14 days of orders (with ratings and who served), today's live orders, attendance, stock.
async function rebuild(db, staffIds) {
  const sid = DEMO_DASH_SHOP_ID;
  for (const t of ["orders", "staff_attendance", "token_counters", "table_sessions", "table_reservations", "shop_members", "menu_items"]) {
    const { error } = await db.from(t).delete().eq("shop_id", sid);
    if (error && !/does not exist|schema cache/i.test(error.message)) throw new Error(`Demo reset failed (${t}): ${error.message}`);
  }
  const { data: items, error: mErr } = await db.from("menu_items").insert(MENU.map(([name, category, price, diet], i) => ({
    shop_id: sid, name, category, price, diet, sort_order: i, available: true, spice: name === "Mirchi bajji",
  }))).select("id, name, price");
  if (mErr) throw new Error(`Demo menu failed: ${mErr.message}`);
  const byName = new Map(items.map((m) => [m.name, m]));
  const menu = MENU.map(([name]) => byName.get(name));

  await db.from("shop_members").insert(STAFF.map((s, i) => ({ shop_id: sid, user_id: staffIds[i], name: s.name, role: s.role, phone: s.phone, email: `${s.phone}@staff.paytoken.app` })));
  const servers = [staffIds[0], staffIds[1], staffIds[3]];

  const r = rng(Number(indiaDay(0).replace(/-/g, "")));
  const now = Date.now();
  const orders = [];
  const counters = [];
  const attendance = [];
  for (let d = -13; d <= 0; d++) {
    const day = indiaDay(d);
    const weekend = [0, 6].includes(new Date(`${day}T12:00:00+05:30`).getUTCDay());
    let token = 0;
    for (const [hour, base] of HOURS) {
      const n = Math.round(base * (weekend ? 1.25 : 1) * (0.7 + r() * 0.6));
      for (let k = 0; k < n; k++) {
        const created = atIndia(day, hour * 60 + Math.floor(r() * 60));
        if (created.getTime() > now - 60000) continue; // nothing in the future
        const lines = new Map();
        const count = 1 + (r() < 0.45 ? 1 : 0) + (r() < 0.15 ? 1 : 0);
        for (let c = 0; c < count; c++) { const m = menu[pickWeighted(r, WEIGHT)]; lines.set(m.id, (lines.get(m.id) || 0) + (r() < 0.25 ? 2 : 1)); }
        const its = [...lines].map(([id, qty]) => { const m = items.find((x) => x.id === id); return { item_id: id, name: m.name, qty, price: m.price, notes: [] }; });
        const amount = its.reduce((s, i) => s + i.qty * i.price, 0);
        const cash = r() < 0.28;
        token += 1;
        const ageMin = (now - created.getTime()) / 60000;
        // Today's last few orders are still being made or waiting at the counter.
        const live = d === 0 && ageMin < 25;
        const readyAt = new Date(created.getTime() + (3 + Math.floor(r() * 6)) * 60000);
        const handedAt = new Date(readyAt.getTime() + (1 + Math.floor(r() * 4)) * 60000);
        const who = servers[Math.floor(r() * servers.length)];
        const rating = r();
        orders.push({
          shop_id: sid, day, token, items: its, amount, payment_mode: cash ? "cash" : "test",
          payment_ref: cash ? "CASH" : `DEMO${Math.floor(r() * 1e9)}`, status: live ? "paid" : "handed_over",
          created_at: created.toISOString(), paid_at: new Date(created.getTime() + 20000).toISOString(),
          ready_at: live && ageMin < 8 ? null : readyAt.toISOString(), handed_over_at: live ? null : handedAt.toISOString(),
          cash_received_at: cash && !live ? created.toISOString() : null,
          ready_by: live && ageMin < 8 ? null : who, handed_by: live ? null : who,
          feedback: !live && rating < 0.22 ? (rating < 0.02 ? "down" : "up") : null,
        });
      }
    }
    counters.push({ shop_id: sid, day, last_token: token });
    for (let i = 0; i < STAFF.length; i++) {
      if (d === 0 && i === 2) continue;
      if (r() < 0.1) continue; // a day off now and then
      const inAt = atIndia(day, 6 * 60 + 15 + Math.floor(r() * 30));
      const outAt = d === 0 ? null : atIndia(day, 14 * 60 + Math.floor(r() * 90));
      attendance.push({ shop_id: sid, user_id: staffIds[i], day, in_at: inAt.toISOString(), out_at: outAt?.toISOString() || null, left_early: false, breaks: [] });
    }
  }
  for (let i = 0; i < orders.length; i += 500) {
    const { error } = await db.from("orders").insert(orders.slice(i, i + 500));
    if (error) throw new Error(`Demo orders failed: ${error.message}`);
  }
  await db.from("token_counters").insert(counters);
  await db.from("staff_attendance").insert(attendance).then(() => {}, () => {});
  // Table bookings: one confirmed for tonight, and two customer requests waiting for an answer.
  const tomorrow = indiaDay(1);
  await db.from("table_reservations").insert([
    { shop_id: sid, name: "Priya", phone: "9000000201", guests: 4, reserve_at: atIndia(tomorrow, 19 * 60 + 30).toISOString(), note: "Birthday, window seat please", status: "requested", source: "customer" },
    { shop_id: sid, name: "Arjun", phone: "9000000202", guests: 2, reserve_at: atIndia(tomorrow, 8 * 60 + 30).toISOString(), note: "", status: "requested", source: "customer" },
    { shop_id: sid, name: "Meena", phone: "9000000203", guests: 6, reserve_at: atIndia(tomorrow, 13 * 60).toISOString(), note: "Family lunch", table_no: 3, status: "booked", source: "staff" },
  ]).then(() => {}, () => {});
  // Daily stock on two items, one running low.
  await db.from("menu_items").update({ stock: 18 }).eq("id", byName.get("Samosa").id);
  await db.from("menu_items").update({ stock: 3 }).eq("id", byName.get("Veg puff").id);
}

// Keeps 4 orders on the kitchen screen (paid, a couple already ready), whatever the time of day,
// so every visitor sees the live board working.
async function topUpLive(db) {
  const sid = DEMO_DASH_SHOP_ID, day = indiaDay(0);
  // Old demo orders still "paid" from yesterday don't count: the kitchen screen shows today's.
  await db.from("orders").update({ status: "handed_over", handed_over_at: new Date().toISOString() }).eq("shop_id", sid).eq("status", "paid").lt("day", day);
  const { data: live } = await db.from("orders").select("id").eq("shop_id", sid).eq("day", day).eq("status", "paid").limit(10);
  const need = 4 - (live?.length || 0);
  if (need <= 0) return;
  const { data: menu } = await db.from("menu_items").select("id, name, price").eq("shop_id", sid).eq("available", true).order("sort_order");
  if (!menu?.length) return;
  const { data: tc } = await db.from("token_counters").select("last_token").eq("shop_id", sid).eq("day", day).maybeSingle();
  let token = tc?.last_token || 0;
  const r = rng(Date.now() % 100000);
  const rows = [];
  for (let k = 0; k < need; k++) {
    token += 1;
    const created = new Date(Date.now() - (need - k) * 3 * 60000);
    const picks = [menu[Math.floor(r() * Math.min(menu.length, 8))], ...(r() < 0.5 ? [menu[Math.floor(r() * menu.length)]] : [])];
    const lines = new Map();
    for (const m of picks) lines.set(m.id, { item_id: m.id, name: m.name, qty: (lines.get(m.id)?.qty || 0) + 1, price: m.price, notes: [] });
    const items = [...lines.values()];
    const cash = k === need - 1;
    rows.push({
      shop_id: sid, day, token, items, amount: items.reduce((a, i) => a + i.qty * i.price, 0), payment_mode: cash ? "cash" : "test",
      payment_ref: cash ? "CASH" : `DEMO${Math.floor(r() * 1e9)}`, status: "paid", created_at: created.toISOString(),
      paid_at: new Date(created.getTime() + 20000).toISOString(), ready_at: k === 0 ? new Date().toISOString() : null,
      requests: k === 1 ? ["spoon", "tissue"] : [],
    });
  }
  const { error } = await db.from("orders").insert(rows);
  if (error) throw new Error(error.message);
  await db.from("token_counters").upsert({ shop_id: sid, day, last_token: token }, { onConflict: "shop_id,day" });
}

// A one-time sign-in code for the demo login (the browser turns it into a session). No password is shared.
export async function demoSignIn(db) {
  const { data, error } = await db.auth.admin.generateLink({ type: "magiclink", email: DEMO_EMAIL });
  const tokenHash = data?.properties?.hashed_token;
  if (error || !tokenHash) throw new Error(`Demo sign-in failed: ${error?.message || "no code"}`);
  return tokenHash;
}
