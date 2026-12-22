import "server-only";
import { gzipSync } from "node:zlib";
import { gmailSend, gmailConfigured, teamAddress } from "@/lib/mailer";

// Everything Paytoken needs to rebuild every shop: emailed to you as one compressed file each night.
// Shop payment keys (shop_gateways) are left out on purpose: they're secret, and the owner can paste them again.
const TABLES = [
  ["shops", "created_at"], ["menu_items", null], ["orders", "created_at"], ["table_sessions", "created_at"], ["table_payments", "created_at"],
  ["table_reservations", null], ["shop_members", null], ["staff_attendance", null], ["plans", null], ["client_payments", null],
  ["plan_orders", null], ["agreement_acceptances", null], ["leads", null], ["prospects", null], ["prospect_visits", null],
  ["marketing_activities", null], ["testimonials", null], ["help_requests", null], ["waiter_calls", null], ["admin_activity", null],
];
const PAGE = 1000, MAX_ROWS = 200000;

async function dump(db, table) {
  const rows = [];
  for (let from = 0; from < MAX_ROWS; from += PAGE) {
    const { data, error } = await db.from(table).select("*").range(from, from + PAGE - 1);
    if (error) return { rows, error: error.message };
    rows.push(...(data || []));
    if (!data || data.length < PAGE) break;
  }
  return { rows };
}

// Builds the backup. → { file (gzip Buffer), counts, errors, bytes }
export async function buildBackup(db) {
  const out = { made_at: new Date().toISOString(), note: "Paytoken backup. Shop Cashfree keys are not included.", tables: {} };
  const counts = {}, errors = {};
  for (const [t] of TABLES) {
    const r = await dump(db, t);
    if (r.error && !r.rows.length) { if (!/does not exist|schema cache/i.test(r.error)) errors[t] = r.error; continue; }
    out.tables[t] = r.rows; counts[t] = r.rows.length;
  }
  const file = gzipSync(Buffer.from(JSON.stringify(out)));
  return { file, counts, errors, bytes: file.length };
}

// Emails it to you. → { ok, error?, counts, bytes }
export async function sendBackup(db) {
  if (!gmailConfigured()) return { ok: false, error: "Add GMAIL_USER and GMAIL_APP_PASSWORD in Vercel to get backups." };
  const b = await buildBackup(db);
  const day = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date());
  if (b.bytes > 20 * 1024 * 1024) return { ok: false, error: `Backup is too big for email (${Math.round(b.bytes / 1048576)} MB). Time to upgrade Supabase to Pro (it keeps daily backups).`, counts: b.counts };
  const rows = Object.entries(b.counts).map(([t, n]) => `<tr><td style="padding:2px 12px 2px 0">${t}</td><td><b>${n.toLocaleString("en-IN")}</b></td></tr>`).join("");
  const html = `<div style="font-family:Arial,sans-serif;max-width:640px"><h2>🗄️ Paytoken backup · ${day}</h2>
    <p>The attached file has all shops, menus, orders, staff, attendance, plans, payments, demo requests and Help requests (shop Cashfree keys are not included).</p>
    <p><b>Keep these emails.</b> If data is ever deleted by mistake, send the file to Claude to put it back.</p>
    <table style="font-size:14px">${rows}</table>
    ${Object.keys(b.errors).length ? `<p style="color:#b91c1c">Could not read: ${Object.entries(b.errors).map(([t, e]) => `${t} (${e})`).join(", ")}</p>` : ""}
    <p style="color:#666">Size: ${Math.max(1, Math.round(b.bytes / 1024))} KB</p></div>`;
  const r = await gmailSend("team", `🗄️ Paytoken backup ${day}`, html, [{ filename: `paytoken-backup-${day}.json.gz`, content: b.file, contentType: "application/gzip" }]);
  return { ok: r.ok, error: r.error, counts: b.counts, bytes: b.bytes, to: teamAddress() };
}
