"use client";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useTr } from "@/components/owner/OwnerShell";
import { isOpenAt, nextOpening, timeLabel } from "@/lib/hours";

const hasHours = (s) => !!(s.opens_at && s.closes_at && s.opens_at !== s.closes_at);
// "today at 6:00 am" → translated pieces.
const whenTr = (tr, when) => when.replace(/^(today|tomorrow)/, (w) => tr(w));

// A bar on every owner/staff page: is the QR taking orders right now? When opening time comes it says
// "Your shop started collecting payments"; at closing time "Day ended, QR stopped". Checks every 20 seconds.
export default function OpenStatus({ shop, compact = false }) {
  const tr = useTr();
  const [open, setOpen] = useState(() => isOpenAt(shop));
  const [flash, setFlash] = useState("");
  const prev = useRef(open);
  useEffect(() => {
    const tick = () => {
      const now = isOpenAt(shop);
      if (now !== prev.current) {
        setFlash(now ? "opened" : "closed");
        setTimeout(() => setFlash(""), 60000);
        try { navigator.vibrate?.(300); } catch {}
      }
      prev.current = now;
      setOpen(now);
    };
    tick();
    const t = setInterval(tick, 20000);
    return () => clearInterval(t);
  }, [shop]);

  const isOwner = shop.role === "owner";
  if (shop.suspended || shop.accepting_orders === false) return null; // other notices explain these
  if (!hasHours(shop) && (shop.closed_days || []).length === 0) {
    if (compact) return isOwner ? <Link href={`/dashboard/${shop.id}/settings#hours`} className="own-status is-unset"><i aria-hidden="true" />{tr("Set hours")}</Link> : null;
    return isOwner ? (
      <div className="open-bar muted-bar" role="status">
        ⏰ {tr("Set your shop hours so the QR takes orders only when you're open.")} <Link href={`/dashboard/${shop.id}/settings#hours`}>{tr("Set hours")}</Link>
      </div>
    ) : null;
  }
  const next = nextOpening(shop);
  // Compact: a small pill in the page header ("● Open till 11:59 pm"); the day-start / day-end news pops up briefly.
  if (compact) return (
    <>
      {flash && <div className={`open-toast ${flash === "opened" ? "ok" : "night"}`} role="alert">{flash === "opened" ? `🎉 ${tr("Good morning! Your shop has started collecting payments. QR orders are ON.")}` : `🌙 ${tr("Day ended. QR orders are now stopped. Customers who scan will see that the shop is closed.")}`}</div>}
      {isOwner ? (
        <Link href={`/dashboard/${shop.id}/settings#hours`} className={`own-status ${open ? "is-open" : "is-closed"}`} title={tr("Change hours")}>
          <i aria-hidden="true" />{open ? `${tr("Open")}${hasHours(shop) ? ` · ${tr("until {t}", { t: timeLabel(shop.closes_at) })}` : ""}` : `${tr("Closed")}${next ? ` · ${tr("opens {when}", { when: whenTr(tr, next) })}` : ""}`}
        </Link>
      ) : (
        <span className={`own-status ${open ? "is-open" : "is-closed"}`}><i aria-hidden="true" />{open ? tr("Open") : tr("Closed")}</span>
      )}
    </>
  );
  return (
    <>
      {flash === "opened" && <div className="open-flash ok" role="alert">🎉 {tr("Good morning! Your shop has started collecting payments. QR orders are ON.")}</div>}
      {flash === "closed" && <div className="open-flash night" role="alert">🌙 {tr("Day ended. QR orders are now stopped. Customers who scan will see that the shop is closed.")}</div>}
      <div className={`open-bar ${open ? "is-open" : "is-closed"}`} role="status">
        {open
          ? <>🟢 <b>{tr("Open")}</b> · {tr("QR is taking orders")}{hasHours(shop) ? ` ${tr("until {t}", { t: timeLabel(shop.closes_at) })}` : ""}</>
          : <>🌙 <b>{tr("Closed")}</b> · {tr("QR orders are stopped")}{next ? ` · ${tr("opens {when}", { when: whenTr(tr, next) })}` : ""}</>}
        {isOwner && <Link href={`/dashboard/${shop.id}/settings#hours`}>{tr("Change hours")}</Link>}
      </div>
    </>
  );
}
