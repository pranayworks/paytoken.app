"use client";
import { useEffect, useState } from "react";
import { supabaseBrowser } from "@/lib/supabaseBrowser";
import { rupees } from "@/lib/format";

// The day's counter clean-up: tokens nobody handed over (closed by themselves) and cash orders nobody came for.
export default function CounterDay({ shop, day }) {
  const [d, setD] = useState(null);
  useEffect(() => {
    if (!day) return;
    setD(null);
    supabaseBrowser().from("orders").select("token, amount, auto_closed, no_show").eq("shop_id", shop.id).eq("day", day).or("auto_closed.eq.true,no_show.eq.true")
      .then(({ data, error }) => setD(error ? null : data || []));
  }, [shop.id, day]);
  if (!d?.length) return null;
  const closed = d.filter((o) => o.auto_closed), gone = d.filter((o) => o.no_show);
  return (
    <div className="card" style={{ display: "grid", gap: 8 }}>
      <h3 style={{ margin: 0 }}>🧹 Counter check</h3>
      {closed.length > 0 && <p style={{ margin: 0 }}><b>{closed.length}</b> paid token(s) were closed by themselves because nobody tapped &quot;Hand over&quot; (tokens {closed.map((o) => `#${o.token}`).join(", ")}). Remind staff to tap it, so customers and the TV screen stay right.</p>}
      {gone.length > 0 && <p style={{ margin: 0 }}><b>{gone.length}</b> cash order(s) were cancelled because the customer never came to pay ({rupees(gone.reduce((n, o) => n + o.amount, 0))}, tokens {gone.map((o) => `#${o.token}`).join(", ")}).</p>}
    </div>
  );
}
