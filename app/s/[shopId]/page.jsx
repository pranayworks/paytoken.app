"use client";
import { igHandle } from "@/lib/site";
import ReserveTable from "@/components/customer/ReserveTable";
import WalletButton from "@/components/customer/WalletSheet";
import HelpButton from "@/components/HelpButton";
import { PoweredBy, ByPaytoken } from "@/components/brand/Logo";
import { hasFeature } from "@/lib/features";
import { use, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useLang } from "@/lib/i18n";
import { lineKey, hasOptions } from "@/lib/options";
import LangToggle from "@/components/customer/LangToggle";
import ThemeToggle from "@/components/customer/ThemeToggle";
import ItemCard from "@/components/customer/ItemCard";
import CartBar from "@/components/customer/CartBar";
import CartSheet from "@/components/customer/CartSheet";
import CustomizeSheet from "@/components/customer/CustomizeSheet";
import TableBar from "@/components/customer/TableBar";
import DietMark from "@/components/customer/DietMark";
import UsualBanner from "@/components/customer/UsualBanner";
import MyToken from "@/components/customer/MyToken";
import UpiPicker from "@/components/customer/UpiPicker";
import { pairFor } from "@/lib/pairing";
import { openCashfreeCheckout } from "@/lib/cashfreeCheckout";
import { whatsappMenuLink } from "@/lib/share";
import { searchItems } from "@/lib/suggest";
import { rupees } from "@/lib/format";
import { parseSpecials } from "@/lib/waOrder";
import PaytokenLoader from "@/components/brand/PaytokenLoader";

const usualKey = (shopId) => `nk_usual_${shopId}`;

export default function CustomerMenu({ params }) {
  const { shopId } = use(params);
  const router = useRouter();
  const { lang, setLang, t, noteLabel, tr } = useLang();
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  const [cat, setCat] = useState("All");
  const [autoPay, setAutoPay] = useState(false);
  const [upi, setUpi] = useState(null); // UPI app buttons after "Pay" // one-tap pay from the cart bar / "Same as last time"
  const [cart, setCart] = useState({}); // key -> { itemId, notes, qty }
  const [customizing, setCustomizing] = useState(null);
  const [cartOpen, setCartOpen] = useState(false);
  const [usual, setUsual] = useState([]);
  const [query, setQuery] = useState("");
  const [tableParam, setTableParam] = useState(null);
  const [diet, setDiet] = useState(""); // "" | "veg" | "nonveg"
  const [tag, setTag] = useState(""); // the shop's own filter ("Bestseller", "Jain"…), or ""

  // WhatsApp ordering links open /s/<shop>?via=wa: the customer is away from the shop, so the cart asks
  // when they'll come. Remembered for 2 hours on this phone, so "Order more" keeps it.
  const [viaWa, setViaWa] = useState(false);
  useEffect(() => {
    const key = `pt_viawa_${shopId}`;
    const fromLink = new URLSearchParams(window.location.search).get("via") === "wa";
    try {
      if (fromLink) { sessionStorage.setItem(key, String(Date.now())); setViaWa(true); }
      else { const at = Number(sessionStorage.getItem(key) || 0); setViaWa(at > 0 && Date.now() - at < 2 * 3600000); }
    } catch { setViaWa(fromLink); }
  }, [shopId]);

  // "Today's special" links from the owner's WhatsApp message: ?via=wa&sp=<id>,<id> shows those items first.
  const [specialIds, setSpecialIds] = useState([]);
  useEffect(() => { setSpecialIds(parseSpecials(new URLSearchParams(window.location.search).get("sp"))); }, []);
  // Back from a wallet top-up payment: /s/<shop>?wallet=<top-up id> opens the wallet and confirms it.
  const [walletReturn, setWalletReturn] = useState("");
  useEffect(() => {
    const id = new URLSearchParams(window.location.search).get("wallet") || "";
    if (/^[0-9a-f-]{36}$/i.test(id)) setWalletReturn(id);
  }, []);

  // Table QR codes open /s/<shop>?t=5. The number is remembered for 3 hours, so "Order more" keeps the table.
  useEffect(() => {
    const key = `pt_table_${shopId}`;
    const n = Number(new URLSearchParams(window.location.search).get("t"));
    try {
      if (Number.isInteger(n) && n >= 1 && n <= 100) {
        sessionStorage.setItem(key, JSON.stringify({ n, at: Date.now() }));
        setTableParam(n);
      } else {
        const saved = JSON.parse(sessionStorage.getItem(key) || "null");
        if (saved && Date.now() - saved.at < 3 * 3600000) setTableParam(saved.n);
      }
    } catch {
      if (Number.isInteger(n) && n >= 1 && n <= 100) setTableParam(n);
    }
  }, [shopId]);

  useEffect(() => {
    fetch(`/api/shops/${shopId}/menu`)
      .then(async (r) => (r.ok ? r.json() : Promise.reject(new Error(r.status === 404 ? "notfound" : "error"))))
      .then(setData)
      .catch((e) => setError(e.message));
  }, [shopId]);

  // Keep the menu fresh while the page is open: the owner may mark something sold out or counter only.
  useEffect(() => {
    const again = () => {
      if (document.visibilityState !== "visible") return;
      fetch(`/api/shops/${shopId}/menu`, { cache: "no-store" }).then((r) => (r.ok ? r.json() : null)).then((d) => d && setData(d)).catch(() => {});
    };
    const t = setInterval(again, 20000);
    document.addEventListener("visibilitychange", again);
    return () => { clearInterval(t); document.removeEventListener("visibilitychange", again); };
  }, [shopId]);

  // Item names and categories in the customer's language (display only; orders keep the shop's names).
  // Categories typed slightly differently ("Cigarettes", "cigarettes ", "Teas") show as one section.
  const items = useMemo(() => {
    const seen = new Map();
    const tidy = (c) => { const v = String(c || "").replace(/\s+/g, " ").trim() || "Menu"; const k = v.toLowerCase().replace(/s$/, ""); if (!seen.has(k)) seen.set(k, v.charAt(0).toUpperCase() + v.slice(1)); return seen.get(k); };
    return (data?.items || []).map((i) => ({ ...i, en: i.name, enCat: i.category, name: tr(i.name), category: tidy(tr(i.category)) }));
  }, [data, lang]); // eslint-disable-line react-hooks/exhaustive-deps
  // ?embed=1: shown inside the phone on our website, so no footer or help button.
  const [embed, setEmbed] = useState(false);
  useEffect(() => { setEmbed(new URLSearchParams(window.location.search).get("embed") === "1"); }, []);
  useEffect(() => { if (data?.shop?.name) document.title = `${data.shop.name} · Order & pay · by Paytoken`; }, [data]);
  useEffect(() => { setCat("All"); }, [lang]); // category names change with the language
  const byId = useMemo(() => new Map(items.map((i) => [i.id, i])), [items]);

  // Resolve saved {itemId, notes, qty} entries against today's menu.
  const resolve = useCallback(
    (entries) =>
      entries
        .map((e) => ({ ...e, key: lineKey(e.itemId, e.notes), item: byId.get(e.itemId), notes: e.notes || [] }))
        .filter((l) => l.item && !l.item.counter_only && l.item.price > 0),
    [byId],
  );

  useEffect(() => {
    if (!items.length) return;
    try {
      const saved = JSON.parse(localStorage.getItem(usualKey(shopId)) || "[]");
      setUsual(resolve(Array.isArray(saved) ? saved : []));
    } catch {}
  }, [items, shopId, resolve]);

  const lines = resolve(Object.values(cart));
  const count = lines.reduce((s, l) => s + l.qty, 0);
  const total = lines.reduce((s, l) => s + l.qty * l.item.price, 0);
  const qtyOf = (id) => lines.filter((l) => l.item.id === id).reduce((s, l) => s + l.qty, 0);

  const addLine = (itemId, notes, qty) =>
    setCart((c) => {
      const key = lineKey(itemId, notes);
      const prev = c[key];
      return { ...c, [key]: { itemId, notes, qty: Math.min(20, (prev?.qty || 0) + qty) } };
    });
  const changeLine = (key, d) =>
    setCart((c) => {
      const prev = c[key];
      if (!prev) return c;
      const qty = Math.min(20, prev.qty + d);
      const next = { ...c };
      if (qty <= 0) delete next[key];
      else next[key] = { ...prev, qty };
      return next;
    });

  const withOptions = hasFeature(data?.shop, "options");
  // Fewer steps: "Add" adds it as it comes (no sugar/strong popup); "Customise" is a small link for those who want it.
  const onAdd = (item) => addLine(item.id, [], 1);
  const canCustomise = (item) => withOptions && hasOptions(item.enCat, item.en, !!item.spice);
  // "₹12 Pay": one tap pays for one of this item (only when the cart is empty, so nothing else gets lost).
  const quickPay = (item) => {
    setCart({ [lineKey(item.id, [])]: { itemId: item.id, notes: [], qty: 1 } });
    setAutoPay(true);
    setCartOpen(true);
  };
  // "Tea QR": a quick-pay card's QR opens /s/<shop>?pay=<item> and pays for that item straight away.
  const quickDone = useRef(false);
  useEffect(() => {
    if (!data || quickDone.current) return;
    const want = new URLSearchParams(window.location.search).get("pay");
    if (!want) return;
    quickDone.current = true;
    const item = items.find((i) => i.id === want);
    const shut = (data.hours && !data.hours.open) || !data.shop.accepting_orders;
    if (item && !shut && !table && !item.counter_only && item.available !== false) quickPay(item);
  }, [data, items]); // eslint-disable-line react-hooks/exhaustive-deps
  // Remove one of this item: the most recently added line (drinks can have several, e.g. "Less sugar" and plain).
  const onMinus = (item) => {
    const keys = Object.keys(cart).filter((k) => cart[k].itemId === item.id);
    if (keys.length) changeLine(keys[keys.length - 1], -1);
  };

  const reorder = () => {
    const next = {};
    for (const l of usual) next[l.key] = { itemId: l.item.id, notes: l.notes, qty: l.qty };
    setCart(next);
    setAutoPay(true); // "Same as last time": straight to paying
    setCartOpen(true);
  };

  const onPaid = async (order, { redirect, cashfree, direct }) => {
    try {
      localStorage.setItem(usualKey(shopId), JSON.stringify(lines.map((l) => ({ itemId: l.item.id, notes: l.notes, qty: l.qty }))));
    } catch {}
    const tokenUrl = `/s/${shopId}/o/${order.orderId}?c=${order.code}`;
    if (direct) {
      // Paid straight to the shop's UPI ID: GPay / PhonePe / Paytm buttons on a phone; on a computer the token page
      // shows the UPI ID to pay. Either way the token page waits for the shop to confirm.
      if (/Android|iPhone|iPad/i.test(navigator.userAgent) && direct.links) {
        setCartOpen(false);
        setUpi({ links: direct.links, amount: order.amount, tokenUrl, direct: true });
        return;
      }
      router.push(tokenUrl);
      return;
    }
    if (cashfree) {
      // On a phone: straight to the customer's UPI app (GPay/PhonePe/Paytm buttons on our page), no Cashfree page.
      if (/Android|iPhone|iPad/i.test(navigator.userAgent)) {
        const r = await fetch(`/api/orders/${order.orderId}/upi`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ code: order.code, sessionId: cashfree.paymentSessionId }) }).catch(() => null);
        const j = r?.ok ? await r.json().catch(() => null) : null;
        if (j?.links) {
          setCartOpen(false);
          setUpi({ links: j.links, amount: order.amount, tokenUrl: `/s/${shopId}/o/${order.orderId}?c=${order.code}`, cashfree });
          return;
        }
      }
      // Otherwise Cashfree's checkout opens in this tab, and returns the customer to the token page.
      const result = await openCashfreeCheckout(cashfree);
      if (result?.error) throw new Error(t.err.payIncomplete);
      return;
    }
    if (redirect) window.location.href = redirect; // PhonePe checkout, then back to the token page
    else router.push(`/s/${shopId}/o/${order.orderId}?c=${order.code}`);
  };

  if (error) return <main className="wrap" style={{ padding: 40 }}><p className="err">{error === "notfound" ? t.shopNotFound : t.err.failed}</p></main>;
  if (!data) return <PaytokenLoader label={t.loading} />;
  const { shop, popular = [], suggest, hours } = data;
  const browse = (hours && !hours.open) || !shop.accepting_orders; // closed: the menu still shows, ordering doesn't
  const suggested = (suggest?.ids || []).map((id) => byId.get(id)).filter(Boolean);
  const dietOk = (i) => !diet || (diet === "veg" ? i.diet === "veg" : i.diet === "nonveg" || i.diet === "egg");
  const tagOk = (i) => !tag || (i.tags || []).includes(tag);
  const shopFilters = (shop.menu_filters || []).filter((f) => items.some((i) => (i.tags || []).includes(f.id)));
  const shown = (query.trim() ? searchItems(items, query) : items.filter((i) => cat === "All" || i.category === cat)).filter(dietOk).filter(tagOk);
  // Filter buttons only when the owner turned them on (Menu → Your menu filters).
  const hasDiet = shop.show_diet_filter === true && items.some((i) => i.diet);
  const removeSoldOut = (ids) => setCart((c) => Object.fromEntries(Object.entries(c).filter(([, v]) => !ids.includes(v.itemId))));
  const cats = ["All", ...new Set(items.map((i) => i.category))];
  const showCats = shop.show_cat_filter !== false && cats.length > 2;
  // Only a table this shop really has (and only on plans with table ordering).
  const table = tableParam && hasFeature(shop, "tables") && tableParam <= Number(shop.table_count || 0) ? tableParam : null;
  const remote = viaWa && !table && hasFeature(shop, "wa_order");
  const specials = hasFeature(shop, "wa_order") ? specialIds.map((id) => byId.get(id)).filter((i) => i && !i.counter_only && i.available !== false && i.price > 0) : [];

  // Cart suggestion: the owner's chosen item, or else something that goes with what's in the cart.
  const inCart = new Set(lines.map((l) => l.item.id));
  const orderable = (i) => i && !i.counter_only && i.price > 0 && !inCart.has(i.id);
  const chosen = byId.get(shop.upsell_item_id);
  const upsellItem = orderable(chosen)
    ? chosen
    : pairFor(lines.map((l) => l.item), items, (i) => orderable(i) && !(withOptions && hasOptions(i.enCat, i.en, !!i.spice)));
  const shareUrl = whatsappMenuLink(shop, items, t.shareLine, `${(process.env.NEXT_PUBLIC_SITE_URL || window.location.origin).replace(/\/+$/, "")}/s/${shopId}`);

  return (
    <main className="cust" style={{ paddingBottom: 110 }}>
      <header className="cust-hero">
        {shop.cover_url && (
          <div className="cust-cover shop-cover-wrap">
            <img className="shop-cover" src={shop.cover_url} alt={shop.name} loading="eager" decoding="async" onError={(e) => { e.currentTarget.parentElement.style.display = "none"; }} />
          </div>
        )}
        <div className={`wrap cust-card-wrap${shop.cover_url ? " has-cover" : ""}`}>
          <div className="cust-shopcard">
            <div className="cust-shop-top">
              <span className="cust-avatar" aria-hidden="true">{(shop.name || "?").trim().charAt(0).toUpperCase()}</span>
              <div className="cust-shop-id">
                <h1>{shop.name}</h1>
                <p className="cust-sub">{shop.area ? `${shop.area} · ` : ""}{t.tagline}</p>
              </div>
            </div>
            <div className="cust-badges">
              <span className={`cust-open ${hours && !hours.open ? "is-closed" : shop.accepting_orders ? "is-open" : "is-paused"}`}>
                <i aria-hidden="true" />{hours && !hours.open ? t.closed : shop.accepting_orders ? t.openNow : t.pausedShort}
              </span>
              <span className="verified-chip" title={t.verifyPay(shop.name)}>✓ {t.verified}</span>
              <ByPaytoken label={t.by} />
            </div>
            <div className="cust-icons">
              <LangToggle lang={lang} setLang={setLang} label={t.language} />
              <ThemeToggle label={t.darkMode} />
              <a href={shareUrl} target="_blank" rel="noreferrer" className="cust-icon-btn cust-share" aria-label={t.share}><span aria-hidden="true">↗</span> {t.share}</a>
              {!embed && <HelpButton who="customer" shopId={shopId} lang={lang} />}
            </div>
          </div>
        </div>
      </header>
      {shop.payment_mode === "test" && <div className="banner">{t.testMode}</div>}
      {table && <TableBar shopId={shopId} table={table} t={t} />}
      <div className="wrap" style={{ maxWidth: 760, paddingTop: 16 }}>
        {!table && <MyToken shopId={shopId} t={t} />}
        {!table && (shop.can_book || shop.wallet_on || shop.wallet_closed) && (
          <div className="cust-tiles">
            {(shop.wallet_on || shop.wallet_closed) && <WalletButton shop={shop} t={t} returnTopup={walletReturn} />}
            {shop.can_book && <ReserveTable shop={shop} t={t} lang={lang} />}
          </div>
        )}
        {remote && !browse && <p className="night-note" role="status">💬 {t.fromWa}</p>}
        {shop.night && !browse && <p className="night-note" role="status">🌙 {t.nightNote(shop.night.extra, shop.night.until, shop.night.some)}</p>}
        {hours && !hours.open && (
          <div className="card closed-card" role="status">
            <div style={{ fontSize: 40 }} aria-hidden="true">🌙</div>
            <h2 style={{ fontSize: 24 }}>{t.closed}</h2>
            {hours.next && <p style={{ fontSize: 18, margin: "6px 0 0" }}>{t.opensAt(t.when(hours.next, t.days))}</p>}
            <p className="muted" style={{ margin: "10px 0 0", fontSize: 14 }}>{t.hours}: {hours.text}</p>
          </div>
        )}
        {hours?.open !== false && !shop.accepting_orders && <p className="card" style={{ textAlign: "center", fontSize: 18 }}>{t.paused}</p>}
        {items.length === 0 ? (
          <p className="card" style={{ textAlign: "center", fontSize: 18 }}>{t.noMenu}</p>
        ) : (
          <>
            {!browse && <UsualBanner lines={usual} t={t} noteLabel={noteLabel} onReorder={reorder} />}
            {!browse && specials.length > 0 && (
              <div className="card special-row" style={{ marginBottom: 14, borderColor: "var(--sun, #f5b400)", borderWidth: 2, display: "grid", gap: 8 }}>
                <div style={{ fontWeight: 800 }}>⭐ {t.special}</div>
                {specials.map((i) => (
                  <div key={i.id} className="row" style={{ justifyContent: "space-between", gap: 8 }}>
                    <span style={{ flex: "1 1 140px" }}>{i.name} · <strong>{rupees(i.price)}</strong></span>
                    <span className="row" style={{ gap: 6 }}>
                      {qtyOf(i.id) > 0 && <span className="muted" aria-label={`${qtyOf(i.id)} in cart`}>✓ {qtyOf(i.id)}</span>}
                      <button className="btn-soft" style={{ padding: "0 14px", minHeight: 34, fontSize: 14 }} onClick={() => onAdd(i)}>+ {t.add}</button>
                    </span>
                  </div>
                ))}
              </div>
            )}
            {!browse && !query && suggested.length > 0 && (
              <div className="suggest">
                <div className="suggest-title">{t.slot[suggest.slot]}</div>
                <div className="suggest-row">
                  {suggested.map((i) => (
                    <button key={i.id} type="button" className="suggest-chip" onClick={() => onAdd(i)}>
                      <strong>{i.name}</strong><span>₹{i.price} · +</span>
                    </button>
                  ))}
                </div>
              </div>
            )}
            <div className="cust-sticky">
            <div className="search-box">
              <span aria-hidden="true">🔍</span>
              <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder={t.search} aria-label={t.search} enterKeyHint="search" />
              {query && <button type="button" className="search-clear" onClick={() => setQuery("")} aria-label={t.clearSearch}>×</button>}
            </div>
            <div className="menu-filters">
              {hasDiet && (
                <div className="diet-toggle" role="group" aria-label={t.vegOnly}>
                  <button type="button" aria-pressed={diet === "veg"} onClick={() => setDiet(diet === "veg" ? "" : "veg")}><DietMark diet="veg" /> {t.vegOnly}</button>
                  <button type="button" aria-pressed={diet === "nonveg"} onClick={() => setDiet(diet === "nonveg" ? "" : "nonveg")}><DietMark diet="nonveg" /> {t.nonVegOnly}</button>
                </div>
              )}
              {shopFilters.length > 0 && (
                <div className="tabs shop-tags" role="group" aria-label="Filters">
                  {shopFilters.map((f) => (
                    <button key={f.id} type="button" className="chip tag-chip" aria-pressed={tag === f.id} onClick={() => setTag(tag === f.id ? "" : f.id)}>{f.label}</button>
                  ))}
                </div>
              )}
              {!query && showCats && (
                <div className="tabs">
                  {cats.map((c) => (
                    <button key={c} className="chip" aria-pressed={c === cat} onClick={() => setCat(c)}>{c === "All" ? t.all : c}</button>
                  ))}
                </div>
              )}
            </div>
            </div>
            {query && shown.length === 0 && <p className="card muted" style={{ textAlign: "center" }}>{t.noMatch(query.trim())}</p>}
            {!query && shown.length === 0 && (tag || diet || cat !== "All") && (
              <p className="card muted" style={{ textAlign: "center" }}>🔍 <button type="button" className="chip" onClick={() => { setTag(""); setDiet(""); setCat("All"); }}>{t.all}</button></p>
            )}
            <div className="grid cust-grid">
              {shown.map((i) => (
                <ItemCard key={i.id} item={i} qty={qtyOf(i.id)} popular={popular.includes(i.id)} t={t} browse={browse}
                  onAdd={() => onAdd(i)} onMinus={() => onMinus(i)}
                  onPay={!table && count === 0 ? () => quickPay(i) : null}
                  onCustomise={canCustomise(i) ? () => setCustomizing(i) : null} />
              ))}
            </div>
          </>
        )}
      </div>
      {!embed && <div className="wrap" style={{ paddingBottom: 96 }}>
        <footer className="shop-legal">
          <b>{shop.contact?.name || shop.name}</b>
          {shop.contact?.address && <span>{shop.contact.address}</span>}
          {shop.contact?.phone && <a href={`tel:+91${shop.contact.phone}`}>📞 {shop.contact.phone}</a>}
          {igHandle(shop.instagram) && <a className="shop-ig" href={`https://www.instagram.com/${igHandle(shop.instagram)}/`} target="_blank" rel="noreferrer">📷 Follow us on Instagram @{igHandle(shop.instagram)}</a>}
          <nav aria-label="Policies"><a href="/terms">Terms</a> · <a href="/privacy">Privacy</a> · <a href="/refund-policy">Cancellation &amp; refunds</a> · <a href="/contact">Contact</a></nav>
        </footer>
        <PoweredBy text={t.ownShop} />
      </div>}
      {!browse && <CartBar count={count} total={total} t={t} onOpen={() => { setAutoPay(false); setCartOpen(true); }}
        onPay={!table ? () => { setAutoPay(true); setCartOpen(true); } : null} />}
      {upi && (
        <UpiPicker links={upi.links} amount={rupees(upi.amount)} t={t}
          onOpened={() => router.push(upi.tokenUrl)}
          onFallback={upi.direct ? () => router.push(upi.tokenUrl) : async () => { const c = upi.cashfree; setUpi(null); await openCashfreeCheckout(c); }}
          fallbackLabel={upi.direct ? t.upiOwnNoApp : ""}
          onClose={() => router.push(upi.tokenUrl)} />
      )}
      {customizing && (
        <CustomizeSheet item={customizing} t={t} noteLabel={noteLabel} onClose={() => setCustomizing(null)}
          onAdd={(notes, qty) => { addLine(customizing.id, notes, qty); setCustomizing(null); }} />
      )}
      {cartOpen && (
        <CartSheet shop={shop} table={table} remote={remote} lines={lines} t={t} noteLabel={noteLabel} onChange={changeLine}
          autoPay={autoPay} onClose={() => { setCartOpen(false); setAutoPay(false); }} onPaid={onPaid} onSoldOut={removeSoldOut}
          upsellItem={upsellItem} onAddUpsell={() => upsellItem && addLine(upsellItem.id, [], 1)} />
      )}
    </main>
  );
}
