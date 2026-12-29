import "server-only";
import { emailConfigured, scriptEmail } from "@/lib/googleScript";
import { ownerWhatsApp } from "@/lib/ownerWa";

const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
const site = () => (process.env.NEXT_PUBLIC_SITE_URL || "https://paytoken-app.vercel.app").replace(/\/+$/, "");

// Staff or owner enters stock: add = "10 more came in", count = "there are exactly 12 now". Writes the stock book,
// puts the item back on the menu when there's stock, and re-arms the low-stock alert.
export async function changeStock(db, shopId, itemId, { add, count, by }) {
  const { data: m } = await db.from("menu_items").select("id, name, stock, available, low_at").eq("id", itemId).eq("shop_id", shopId).maybeSingle();
  if (!m) return { error: "Item not found", status: 404 };
  const now = Number.isInteger(add) ? Math.min(100000, (m.stock || 0) + add) : Math.min(100000, count);
  const patch = { stock: now, ...(now > 0 && !m.available ? { available: true } : {}), ...(now === 0 ? { available: false } : {}), ...(now > (m.low_at ?? 2) ? { low_alerted_at: null } : {}) };
  const { error } = await db.from("menu_items").update(patch).eq("id", m.id);
  if (error) return { error: "Could not save. Please try again.", status: 500 };
  await db.from("stock_moves").insert({ shop_id: shopId, item_id: m.id, item_name: m.name.slice(0, 80), kind: Number.isInteger(add) ? "add" : "count", qty: Number.isInteger(add) ? add : count, after: now, by_name: (by || "").slice(0, 80) });
  return { ok: true, stock: now, name: m.name };
}

// A cancelled order (customer cancelled, or never came to pay): its items go back on the shelf.
// Not used for "item ran out" refunds: there the item really is gone.
export async function returnStock(db, order, by = "") {
  const qty = new Map();
  for (const i of order.items || []) if (i.item_id && i.qty > 0) qty.set(i.item_id, (qty.get(i.item_id) || 0) + i.qty);
  if (!qty.size) return 0;
  const { data: items } = await db.from("menu_items").select("id, name, stock, available, low_at").eq("shop_id", order.shop_id).in("id", [...qty.keys()]);
  let n = 0;
  for (const m of items || []) {
    if (m.stock === null || m.stock === undefined) continue; // not tracked
    const now = Math.min(100000, m.stock + qty.get(m.id));
    const { error } = await db.from("menu_items").update({ stock: now, ...(now > 0 && !m.available ? { available: true } : {}) }).eq("id", m.id);
    if (error) continue;
    await db.from("stock_moves").insert({ shop_id: order.shop_id, item_id: m.id, item_name: m.name.slice(0, 80), kind: "return", qty: qty.get(m.id), after: now, order_id: order.id, by_name: by.slice(0, 80) });
    n += 1;
  }
  return n;
}

// Every few minutes: items at or below their alert level (default 2 left) → one email to the owner per shop,
// once per restock. "Marlboro: 2 left. Please add stock."
export async function lowStockAlerts(db) {
  const { data: low, error } = await db.from("menu_items").select("id, shop_id, name, stock, low_at, shops!menu_items_shop_id_fkey(name, owner_id)")
    .not("stock", "is", null).is("low_alerted_at", null).limit(500);
  if (error) return 0; // database update 045 not run yet
  const per = {};
  for (const m of (low || []).filter((x) => x.stock <= (x.low_at ?? 2))) (per[m.shop_id] ||= { shop: m.shops, items: [] }).items.push(m);
  let sent = 0;
  for (const [shopId, p] of Object.entries(per)) {
    await db.from("menu_items").update({ low_alerted_at: new Date().toISOString() }).in("id", p.items.map((m) => m.id));
    // WhatsApp (if the owner turned alerts on): "📦 Low stock: Samosa finished, Tea 2 left. Add stock in Paytoken → Stock."
    const short = [...p.items].sort((a, b) => a.stock - b.stock).slice(0, 6).map((m) => `${m.name} ${m.stock === 0 ? "finished" : `${m.stock} left`}`).join(", ");
    await ownerWhatsApp(db, shopId, `📦 Low stock: ${short}${p.items.length > 6 ? ` and ${p.items.length - 6} more` : ""}. Add stock in Paytoken → Stock.`);
    if (!emailConfigured() || !p.shop?.owner_id) continue;
    const { data: u } = await db.auth.admin.getUserById(p.shop.owner_id);
    if (!u?.user?.email) continue;
    const list = p.items.sort((a, b) => a.stock - b.stock).map((m) => `<li><b>${esc(m.name)}</b>: ${m.stock === 0 ? "<b style=\"color:#b91c1c\">finished (sold out on the menu)</b>" : `only <b>${m.stock}</b> left`}</li>`).join("");
    const first = p.items[0];
    await scriptEmail(u.user.email, `📦 Low stock: ${first.name} ${first.stock === 0 ? "finished" : `${first.stock} left`}${p.items.length > 1 ? ` (+${p.items.length - 1} more)` : ""} · ${p.shop.name}`,
      `<div style="font-family:Arial,sans-serif;font-size:15px;max-width:560px"><h2 style="margin:0 0 6px">📦 Time to restock</h2>
      <p>These items at ${esc(p.shop.name)} are running out:</p><ul>${list}</ul>
      <a href="${site()}/dashboard/${shopId}/stock" style="background:#CC1F3C;color:#fff;text-decoration:none;font-weight:700;padding:9px 14px;border-radius:8px">Add stock</a></div>`);
    sent += 1;
  }
  return sent;
}
