// "Did all of yesterday's UPI money reach the bank?"
// day: "YYYY-MM-DD" (India). collected: rupees paid by UPI that day (orders + wallet top-ups by UPI).
// settlements: Cashfree's list ({ collected, charges, amount, status, utr, from, till, at }).
// Cashfree pays in batches whose time window can cover more than one day, so we take every settlement whose
// window ends on that day or the morning after, and compare what Cashfree collected with what Paytoken saw.
const indiaDay = (iso) => (iso ? new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date(iso)) : "");

export function moneyCheck(day, collected, settlements = []) {
  const next = new Date(`${day}T12:00:00Z`); next.setUTCDate(next.getUTCDate() + 1);
  const nextDay = next.toISOString().slice(0, 10);
  const mine = settlements.filter((s) => s.till ? [day, nextDay].includes(indiaDay(s.till)) && indiaDay(s.from || s.till) <= day : false);
  if (collected <= 0 && !mine.length) return { day, collected: 0, status: "none" };
  if (!mine.length) return { day, collected, status: "pending" }; // Cashfree hasn't sent it yet
  const got = Math.round(mine.reduce((n, s) => n + s.collected, 0));
  const fee = Math.round(mine.reduce((n, s) => n + s.charges, 0) * 100) / 100;
  const toBank = Math.round(mine.reduce((n, s) => n + s.amount, 0) * 100) / 100;
  const inBank = mine.every((s) => s.status === "SUCCESS");
  const diff = got - collected;
  return { day, collected, cashfree: got, fee, toBank, inBank, utr: mine.map((s) => s.utr).filter(Boolean).join(", "),
    status: Math.abs(diff) <= 1 ? (inBank ? "ok" : "onWay") : "diff", diff };
}
