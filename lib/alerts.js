import "server-only";

// "Has this happened in the last N minutes?" using the system_alerts table. If not, records it now and returns true.
// Used so a background check runs at most every few minutes, and the same alert is emailed at most once per period.
// If the table is not there yet (database update 040) it says yes, so nothing is silently skipped.
export async function claim(db, key, minutes, note = "") {
  const since = new Date(Date.now() - minutes * 60000).toISOString();
  const { data, error } = await db.from("system_alerts").select("key, last_at, times").eq("key", key).maybeSingle();
  if (error) return true;
  if (data && data.last_at > since) return false;
  const row = { key, last_at: new Date().toISOString(), times: (data?.times || 0) + 1, note: String(note).slice(0, 500) };
  // Only one caller wins when two run at once: update only if last_at is still the old value.
  if (data) {
    const { data: upd } = await db.from("system_alerts").update(row).eq("key", key).eq("last_at", data.last_at).select("key");
    return !!upd?.length;
  }
  const { error: insErr } = await db.from("system_alerts").insert(row);
  return !insErr;
}
