import "server-only";
import { supabaseAdmin } from "@/lib/supabaseAdmin";

// Real data for the sales website. Every call fails quietly to "nothing to show",
// so the website never breaks because of the database.

// Live numbers are shown only once they look meaningful (default 500 real paid orders).
const MIN_ORDERS = Number(process.env.STATS_MIN_ORDERS || 500);

export async function getPublicStats() {
  try {
    const { data, error } = await supabaseAdmin().rpc("public_stats");
    const row = Array.isArray(data) ? data[0] : data;
    if (error || !row) return null;
    const stats = { ordersServed: Number(row.orders_served), liveShops: Number(row.live_shops), ordersToday: Number(row.orders_today) };
    return stats.ordersServed >= MIN_ORDERS ? stats : null;
  } catch {
    return null;
  }
}

export async function getTestimonials() {
  try {
    const { data, error } = await supabaseAdmin()
      .from("testimonials").select("id, person_name, shop_name, area, quote, photo_url, rating")
      .eq("approved", true).order("sort").order("created_at", { ascending: false }).limit(9);
    return error ? [] : data;
  } catch {
    return [];
  }
}

export async function getShowcaseShops() {
  try {
    const { data, error } = await supabaseAdmin()
      .from("shops").select("id, name").eq("show_on_website", true).neq("payment_mode", "test").order("created_at").limit(40);
    // Never show the team's demo or test shops as real customers.
    return error ? [] : data.filter((s) => !/\b(demo|test)\b/i.test(s.name || ""));
  } catch {
    return [];
  }
}
