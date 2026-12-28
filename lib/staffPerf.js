// Staff performance: orders each person marked ready / handed over, their sales, speed and hours on duty.
// Pure functions (no database), so they can be tested.

const MIN = 60000;
const ms = (t) => (t ? Date.parse(t) : NaN);

// Minutes worked in one attendance record (open shifts count until `now`), minus breaks.
export function shiftMinutes(a, now = Date.now()) {
  const start = ms(a.in_at);
  const end = a.out_at ? ms(a.out_at) : now;
  if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start) return 0;
  let breaks = 0;
  for (const b of Array.isArray(a.breaks) ? a.breaks : []) {
    const f = Math.max(start, ms(b.from)), t = Math.min(end, b.to ? ms(b.to) : end);
    if (Number.isFinite(f) && Number.isFinite(t) && t > f) breaks += t - f;
  }
  return Math.max(0, Math.round((end - start - breaks) / MIN));
}

/**
 * orders:     [{ id, amount, status, paid_at, ready_at, handed_over_at?, ready_by, handed_by }]  (paid / handed over only)
 * people:     [{ user_id, name, role }]  (owner first, then team)
 * attendance: [{ user_id, in_at, out_at, breaks }]
 */
export function staffPerformance({ orders = [], people = [], attendance = [], now = Date.now() }) {
  const known = new Set(people.map((p) => p.user_id));
  const rows = people.map((p) => {
    const readied = orders.filter((o) => o.ready_by === p.user_id);
    const handed = orders.filter((o) => o.handed_by === p.user_id);
    const prep = readied.map((o) => (ms(o.ready_at) - ms(o.paid_at)) / MIN).filter((m) => Number.isFinite(m) && m >= 0 && m < 240);
    const shifts = attendance.filter((a) => a.user_id === p.user_id).sort((a, b) => ms(a.in_at) - ms(b.in_at)).map((a) => {
      const from = ms(a.in_at), to = a.out_at ? ms(a.out_at) : now;
      const inShift = (t) => { const x = ms(t); return Number.isFinite(x) && x >= from && x <= to; };
      return {
        in_at: a.in_at, out_at: a.out_at || null, minutes: shiftMinutes(a, now),
        readied: readied.filter((o) => inShift(o.ready_at)).length,
        handed: handed.filter((o) => inShift(o.handed_over_at || o.ready_at || o.paid_at)).length,
      };
    });
    const minutes = shifts.reduce((n, s) => n + s.minutes, 0);
    return {
      user_id: p.user_id, name: p.name || "", role: p.role || "",
      readied: readied.length,
      handed: handed.length,
      sales: handed.reduce((n, o) => n + (Number(o.amount) || 0), 0),
      avgPrepMin: prep.length ? Math.round((prep.reduce((n, m) => n + m, 0) / prep.length) * 10) / 10 : null,
      minutes,
      perHour: minutes >= 30 ? Math.round(((handed.length || readied.length) / (minutes / 60)) * 10) / 10 : null,
      shifts,
    };
  });
  // Orders with nobody recorded (before this feature, or marked by a removed team member).
  const notRecorded = orders.filter((o) => !known.has(o.handed_by) && !known.has(o.ready_by)).length;
  rows.sort((a, b) => b.handed + b.readied - (a.handed + a.readied) || a.name.localeCompare(b.name));
  return { rows, total: orders.length, notRecorded };
}
