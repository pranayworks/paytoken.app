"use client";
import { use, useEffect, useState } from "react";
import { INSTAGRAM, igHandle } from "@/lib/site";
import QRCode from "qrcode";
import ShopFrame from "@/components/owner/ShopFrame";
import Locked from "@/components/owner/Locked";
import { hasFeature } from "@/lib/features";
import { supabaseBrowser } from "@/lib/supabaseBrowser";
import TableBoard from "@/components/owner/TableBoard";
import PrinterPanel from "@/components/owner/PrinterPanel";

// Tables page: the live floor plan, and (for the owner or manager) table count and QR codes.
function Tables({ shop, reload }) {
  const [setup, setSetup] = useState(!Number(shop.table_count || 0));
  if (!hasFeature(shop, "tables")) return <Locked shop={shop} feature="tables" />;
  const canSetup = shop.role === "owner" || shop.role === "manager";
  return (
    <div style={{ display: "grid", gap: 18 }}>
      <TableBoard shop={shop} />
      <div className="no-print"><PrinterPanel compact /></div>
      {canSetup && (
        <div className="no-print">
          <button type="button" className="ad-btn" onClick={() => setSetup((v) => !v)}>{setup ? "Hide table setup" : "⚙️ Number of tables & table QR codes"}</button>
        </div>
      )}
      {canSetup && setup && <TableSetup shop={shop} reload={reload} />}
    </div>
  );
}

// Set how many tables the shop has, then print one QR per table.
function TableSetup({ shop, reload }) {
  const [count, setCount] = useState(String(shop.table_count || 0));
  const [msg, setMsg] = useState(null);
  const [busy, setBusy] = useState(false);
  const [qrs, setQrs] = useState([]);
  const saved = Number(shop.table_count || 0);

  useEffect(() => {
    const base = (process.env.NEXT_PUBLIC_SITE_URL || window.location.origin).replace(/\/+$/, "");
    const link = shop.slug ? `${base}/${shop.slug}` : `${base}/s/${shop.id}`;
    let live = true;
    Promise.all(Array.from({ length: saved }, (_, i) => {
      const url = `${link}?t=${i + 1}`;
      return QRCode.toDataURL(url, { width: 360, margin: 1 }).then((img) => ({ n: i + 1, url, img }));
    })).then((list) => { if (live) setQrs(list); });
    return () => { live = false; };
  }, [shop.id, shop.slug, saved]);

  if (!hasFeature(shop, "tables")) return <Locked shop={shop} feature="tables" />;

  const save = async (e) => {
    e.preventDefault();
    const n = Number(count);
    if (!Number.isInteger(n) || n < 0 || n > 100) return setMsg({ ok: false, text: "Enter a number from 0 to 100." });
    setBusy(true);
    const { error } = await supabaseBrowser().from("shops").update({ table_count: n }).eq("id", shop.id);
    setBusy(false);
    if (error) {
      setCount(String(saved)); // keep the box matching the QR codes shown
      return setMsg({ ok: false, text: shop.is_demo || /Locked in the demo/.test(error.message || "") ? "🔒 Locked in the demo. In your own shop you choose how many tables you have." : /table_count/.test(error.message) ? "Ask Paytoken to run the latest database update first." : "Could not save. Please try again." });
    }
    setMsg({ ok: true, text: n ? `Saved. ${n} table QR code${n === 1 ? "" : "s"} below.` : "Saved. Table ordering is off." });
    reload();
  };

  return (
    <div style={{ display: "grid", gap: 18 }}>
      <form className="card no-print" onSubmit={save} style={{ display: "grid", gap: 10 }}>
        <h2 style={{ fontSize: 22 }}>🍽️ Table ordering</h2>
        <p className="muted" style={{ margin: 0 }}>
          Each table gets its own QR code. Customers scan it, order and pay, and the KOT screen shows <strong>Table 5</strong> on the order.
          They can also tap <strong>Call waiter</strong> (or ask for water or the bill), and the KOT screen rings with the table number.
        </p>
        <div className="row">
          <label style={{ fontWeight: 600 }}>Number of tables{" "}
            <input type="number" min={0} max={100} inputMode="numeric" value={count} onChange={(e) => setCount(e.target.value)} style={{ width: 110 }} />
          </label>
          <button className="btn-red" disabled={busy}>{busy ? "Saving…" : "Save"}</button>
          {saved > 0 && (shop.is_demo ? <button type="button" className="btn-soft" disabled title="Locked in the demo">🔒 Print table QR codes</button> : <button type="button" className="btn-soft" onClick={() => window.print()}>🖨️ Print table QR codes</button>)}
        </div>
        {msg && <p className={msg.ok ? "okmsg" : "err"} style={{ margin: 0 }}>{msg.text}</p>}
        <p className="muted" style={{ margin: 0, fontSize: 13 }}>Tip: stick each QR on its table. The shop&apos;s main QR still works for counter and takeaway orders.</p>
      </form>
      {saved > 0 && (
        <div className="table-qr-grid">
          {qrs.map((q) => (
            <div key={q.n} className="table-qr">
              <h4>Table {q.n}</h4>
              <p><strong>{shop.name}</strong></p>
              <img src={q.img} alt={`QR code for table ${q.n}`} />
              <p>Scan to order · Call waiter</p>
              <p className="te">స్కాన్ చేసి ఆర్డర్ చేయండి</p>
              {INSTAGRAM && <p style={{ fontSize: 12, fontWeight: 700 }}>📷 Instagram {INSTAGRAM.handle}</p>}
              {igHandle(shop.instagram) && <p style={{ fontSize: 12, fontWeight: 700 }}>📷 @{igHandle(shop.instagram)}</p>}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export default function TablesPage({ params }) {
  const { shopId } = use(params);
  return <ShopFrame shopId={shopId} page="tables">{(shop, reload) => <Tables shop={shop} reload={reload} />}</ShopFrame>;
}
