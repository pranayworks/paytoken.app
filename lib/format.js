export const rupees = (n) => "₹" + Number(n || 0).toLocaleString("en-IN");

export const indiaTime = (iso) =>
  iso ? new Date(iso).toLocaleTimeString("en-IN", { timeZone: "Asia/Kolkata", hour: "2-digit", minute: "2-digit" }) : "";

// India business day as YYYY-MM-DD. Matches public.india_today() in the database.
export const indiaToday = () =>
  new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());

// Orders from last night that are still waiting stay on today's lists until handed over (tea stalls open past midnight).
export const indiaYesterday = () => {
  const [y, m, d] = indiaToday().split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d - 1)).toISOString().slice(0, 10);
};
// PostgREST filter: today's orders, plus last night's still-paid ones (paid in the last 6 hours).
export const todayOrNight = () =>
  `day.eq.${indiaToday()},and(day.eq.${indiaYesterday()},status.eq.paid,paid_at.gt.${new Date(Date.now() - 6 * 3600000).toISOString()})`;
export const isNight = (o) => !!o?.day && o.day !== indiaToday();

export const isUuid = (s) => typeof s === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(s);
