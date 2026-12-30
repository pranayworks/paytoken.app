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
import DynCard from "@/components/customer/dyn/DynCard";
import ItemSheet from "@/components/customer/dyn/ItemSheet";
import CrowdMeter from "@/components/customer/dyn/CrowdMeter";
import OfferBanner from "@/components/customer/dyn/OfferBanner";
import { THEMES, offerLive } from "@/lib/offers";
import { useVoice } from "@/components/customer/dyn/useVoice";
import { flyToCart } from "@/components/customer/dyn/flyToCart";
import { foodIcon } from "@/components/customer/dyn/foodIcon";
import { menuOpt, daySlot, orderCategories } from "@/lib/menuOpts";
import { useShopTheme } from "@/components/customer/useShopTheme";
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
const favKey = (shopId) => `pt_fav_${shopId}`;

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
  const [quickF, setQuickF] = useState(""); // new menu quick filter: "" | "under" | "spicy" | "best"
  const [favs, setFavs] = useState([]); // ❤️ item ids, on this phone
  const [sheetAt, setSheetAt] = useState(null); // { list, index }: item details sheet
  const [toast, setToast] = useState("");
  const [activeCat, setActiveCat] = useState("");
  const [slot, setSlot] = useState("morning");
  useEffect(() => { setSlot(daySlot()); const t = setInterval(() => setSlot(daySlot()), 5 * 60000); return () => clearInterval(t); }, []);
  useEffect(() => { try { const v = JSON.parse(localStorage.getItem(favKey(shopId)) || "[]"); if (Array.isArray(v)) setFavs(v.slice(0, 50)); } catch {} }, [shopId]);
  const toggleFav = (item) => setFavs((cur) => {
    const next = cur.includes(item.id) ? cur.filter((x) => x !== item.id) : [item.id, ...cur].slice(0, 50);
    try { localStorage.setItem(favKey(shopId), JSON.stringify(next)); } catch {}
    return next;
  });
  const toastTimer = useRef(null);
  const say = (text) => { setToast(text); clearTimeout(toastTimer.current); toastTimer.current = setTimeout(() => setToast(""), 2600); };
  const voice = useVoice(lang, (text) => setQuery(text));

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

  const onPaid = async (order, { redirect, cashfree }) => {
    try {
      localStorage.setItem(usualKey(shopId), JSON.stringify(lines.map((l) => ({ itemId: l.item.id, notes: l.notes, qty: l.qty }))));
    } catch {}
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

  // New menu: the owner's dark look by default (a customer's own 🌙/☀️ choice on this phone wins).
  const ownerDark = menuOpt(data?.shop, "dark");
  useShopTheme(!!data, embed ? true : ownerDark, embed);

  // Live info: an item in the cart that just went off the menu (sold out) is taken out, with a short note.
  const liveOn = menuOpt(data?.shop, "live");
  const knownNames = useRef(new Map()); // names of items seen on the menu, so "X just sold out" can name them
  items.forEach((i) => knownNames.current.set(i.id, i.name));
  useEffect(() => {
    if (!data || !liveOn) return;
    const gone = [...new Set(Object.values(cart).map((c) => c.itemId))].filter((id) => !byId.has(id));
    if (!gone.length) return;
    const names = gone.map((id) => knownNames.current.get(id) || "").filter(Boolean);
    setCart((c) => Object.fromEntries(Object.entries(c).filter(([, v]) => !gone.includes(v.itemId))));
    say(t.dyn.soldOut(names.join(", ") || t.dyn.items(gone.length)));
  }, [data]); // eslint-disable-line react-hooks/exhaustive-deps

  // Categories that follow the scroll: the chip of the section on screen lights up.
  const secRefs = useRef({});
  useEffect(() => {
    if (typeof IntersectionObserver === "undefined") return;
    const els = Object.values(secRefs.current).filter(Boolean);
    if (!els.length) return;
    const io = new IntersectionObserver((entries) => {
      const vis = entries.filter((e) => e.isIntersecting).sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top)[0];
      if (vis) setActiveCat(vis.target.dataset.cat || "");
    }, { rootMargin: "-140px 0px -55% 0px" });
    els.forEach((el) => io.observe(el));
    return () => io.disconnect();
  }, [data, query, diet, quickF, tag, cat, lang]);
  useEffect(() => { document.querySelector(".dyn-cats .on")?.scrollIntoView?.({ block: "nearest", inline: "center", behavior: "smooth" }); }, [activeCat]);

  if (error) return <main className="wrap" style={{ padding: 40 }}><p className="err">{error === "notfound" ? t.shopNotFound : t.err.failed}</p></main>;
  if (!data) return <PaytokenLoader label={t.loading} />;
  const { shop, popular = [], suggest, hours, offers = [] } = data;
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

  // ---------- New dynamic menu (each part can be turned off by the owner: Settings → Customer menu) ----------
  const O = (k) => menuOpt(shop, k);
  const big = O("photos"), quick = O("quick"), anim = O("anim"), useSheet = O("sheet"), favOn = O("favs"), filtersOn = O("filters");
  const pairsFor = (item) => {
    if (!O("combo")) return [];
    const out = [];
    for (let k = 0; k < 3; k++) {
      const got = new Set([item.id, ...out.map((x) => x.id)]);
      const p = pairFor([item, ...out], items, (i) => orderable(i) && !got.has(i.id) && !(withOptions && hasOptions(i.enCat, i.en, !!i.spice)));
      if (!p || got.has(p.id)) break;
      out.push(p);
    }
    return out;
  };
  const addFx = (item, el, qty = 1) => { if (anim && el) flyToCart(el, `+${qty}`); say(t.dyn.added(item.name)); };
  const addOne = (item, el) => { onAdd(item); addFx(item, el); };
  const popSet = new Set(popular);
  const qf = (i) => !quickF || (quickF === "under" ? i.price > 0 && i.price <= 50 : quickF === "spicy" ? !!i.spice : popSet.has(i.id));
  const pool = (query.trim() ? searchItems(items, query) : items).filter(dietOk).filter(tagOk).filter(qf);
  const catOrder = O("tod") ? orderCategories(cats.slice(1), items, slot) : cats.slice(1);
  const sectioned = quick && showCats && !query.trim();
  const sections = sectioned ? catOrder.map((c) => ({ c, list: pool.filter((i) => i.category === c) })).filter((x) => x.list.length)
    : [{ c: "", list: query.trim() ? pool : pool.filter((i) => cat === "All" || i.category === cat) }];
  const flat = sections.flatMap((x) => x.list);
  const openSheet = (list) => (item) => setSheetAt({ list, index: Math.max(0, list.findIndex((x) => x.id === item.id)) });
  const opener = (list) => (item) => (useSheet ? openSheet(list)(item) : canCustomise(item) ? setCustomizing(item) : null);
  const hasVeg = items.some((i) => i.diet === "veg"), hasNon = items.some((i) => i.diet === "nonveg" || i.diet === "egg");
  const chips = filtersOn ? [
    hasVeg && hasNon && { id: "veg", on: diet === "veg", label: <><DietMark diet="veg" /> {t.dyn.veg}</>, tap: () => setDiet(diet === "veg" ? "" : "veg") },
    hasVeg && hasNon && { id: "non", on: diet === "nonveg", label: <><DietMark diet="nonveg" /> {t.dyn.nonveg}</>, tap: () => setDiet(diet === "nonveg" ? "" : "nonveg") },
    items.some((i) => i.price > 0 && i.price <= 50) && items.some((i) => i.price > 50) && { id: "under", on: quickF === "under", label: t.dyn.under(rupees(50)), tap: () => setQuickF(quickF === "under" ? "" : "under") },
    items.some((i) => i.spice) && { id: "spicy", on: quickF === "spicy", label: <>🌶 {t.dyn.spicy}</>, tap: () => setQuickF(quickF === "spicy" ? "" : "spicy") },
    popular.length > 0 && !shopFilters.some((f) => /best/i.test(`${f.id} ${f.label}`)) && { id: "best", on: quickF === "best", label: <>★ {t.dyn.best}</>, tap: () => setQuickF(quickF === "best" ? "" : "best") },
  ].filter(Boolean) : [];
  const popItems = O("live") ? popular.map((id) => byId.get(id)).filter((i) => i && !i.counter_only && i.price > 0).slice(0, 8) : [];
  const favItems = favOn ? favs.map((id) => byId.get(id)).filter(Boolean) : [];
  const mini = (list, i) => (
    <button key={i.id} type="button" className="dyn-mini" onClick={() => opener(list)(i) ?? null}>
      <span className="dyn-mini-pic"><span aria-hidden="true">{foodIcon(i)}</span>{i.photo_url && <img src={i.photo_url} alt="" loading="lazy" decoding="async" onError={(e) => { e.currentTarget.style.display = "none"; }} />}</span>
      <strong>{i.name}</strong>
      <span className="dyn-mini-foot"><b>{rupees(i.price)}</b>
        {!browse && !i.counter_only && <span role="button" tabIndex={0} className="dyn-mini-add" aria-label={`${t.add} ${i.name}`}
          onClick={(e) => { e.stopPropagation(); addOne(i, e.currentTarget); }} onKeyDown={(e) => { if (e.key === "Enter") { e.stopPropagation(); addOne(i, e.currentTarget); } }}>{qtyOf(i.id) ? qtyOf(i.id) : "+"}</span>}
      </span>
    </button>
  );
  const card = (list) => (i, idx) => (
    <DynCard key={i.id} item={i} idx={idx} deal={deals[i.id]} qty={qtyOf(i.id)} popular={popSet.has(i.id)} fav={favs.includes(i.id)} t={t} browse={browse} big={big} quick={quick}
      onAdd={(el) => addOne(i, el)} onMinus={() => onMinus(i)} onOpen={useSheet || canCustomise(i) ? opener(list) : null} onFav={favOn ? toggleFav : null}
      onPay={!table && count === 0 ? () => quickPay(i) : null} />
  );
  const closedNow = hours && !hours.open;
  // Offers & festivals: names for offer texts, a tag on each item an offer is on, and the festival look.
  const itemNames = Object.fromEntries(items.map((i) => [i.id, i.name]));
  const liveOffers = offers.filter((o) => offerLive(o));
  const deals = {};
  for (const o of liveOffers) for (const id of o.item_ids || []) {
    if (deals[id]) continue;
    if (o.kind === "price") deals[id] = { price: o.value, tag: rupees(o.value) };
    else if (o.kind === "bxgy") deals[id] = { tag: t.offer.free(o.buy, o.get) };
    else if (o.kind === "combo") deals[id] = { tag: t.offer.combo("", rupees(o.value)).trim() };
    else if (o.kind === "pct") deals[id] = { tag: t.offer.pct(o.value) };
  }
  for (const o of liveOffers) if (o.kind === "bxgy" && !(o.item_ids || []).length) for (const i of items) deals[i.id] ||= { tag: t.offer.free(o.buy, o.get) };
  const festTheme = liveOffers.find((o) => o.theme && o.theme !== "none")?.theme;
  const festEmoji = festTheme ? THEMES[festTheme]?.emoji : "";

  return (
    <main className={`cust dyn${anim ? " anim" : ""}`} style={{ paddingBottom: 110 }}>
      <header className={`dyn-hero${shop.cover_url && !embed ? " has-cover" : ""}${festEmoji ? ` fest th-${festTheme}` : ""}`}>
        {festEmoji && <div className="dyn-fest" aria-hidden="true">{Array.from({ length: 7 }, (_, k) => <span key={k} style={{ "--k": k }}>{festEmoji}</span>)}</div>}
        {shop.cover_url && !embed && <img className="dyn-cover" src={shop.cover_url} alt="" loading="eager" decoding="async" onError={(e) => { e.currentTarget.style.display = "none"; }} />}
        <div className="dyn-hero-shade" aria-hidden="true" />
        <div className="wrap dyn-hero-in">
          <div className="dyn-icons">
            <LangToggle lang={lang} setLang={setLang} label={t.language} />
            <ThemeToggle label={t.darkMode} />
            <a href={shareUrl} target="_blank" rel="noreferrer" className="cust-icon-btn cust-share" aria-label={t.share}><span aria-hidden="true">↗</span></a>
            {!embed && <HelpButton who="customer" shopId={shopId} lang={lang} />}
          </div>
          <div className="dyn-id">
            <span className="dyn-avatar" aria-hidden="true">{(shop.name || "?").trim().charAt(0).toUpperCase()}</span>
            <div>
              <h1>{shop.name}</h1>
              <p>{shop.area ? `${shop.area} · ` : ""}{t.tagline}</p>
            </div>
          </div>
          <div className="dyn-pills">
            <span className={`cust-open ${closedNow ? "is-closed" : shop.accepting_orders ? "is-open" : "is-paused"}`}><i aria-hidden="true" />{closedNow ? t.closed : shop.accepting_orders ? t.openNow : t.pausedShort}</span>
            {O("live") && !browse && <span className="dyn-livechip"><i className="dyn-live-dot" aria-hidden="true" />{t.dyn.live}</span>}
            {!O("crowd") && shop.show_wait !== false && shop.wait && !browse && <span className={`cust-wait${shop.wait.min >= 15 ? " long" : ""}`}>⏱️ {shop.wait.orders ? t.waitMin(shop.wait.min) : t.waitNone}</span>}
            <span className="verified-chip" title={t.verifyPay(shop.name)}>✓ {t.verified}</span>
            <ByPaytoken label={t.by} />
          </div>
          {O("crowd") && !browse && <CrowdMeter wait={shop.wait} t={t} />}
        </div>
      </header>
      {shop.payment_mode === "test" && <div className="banner">{t.testMode}</div>}
      {table && <TableBar shopId={shopId} table={table} t={t} />}
      <div className="wrap dyn-wrap">
        {O("tod") && !browse && <div className="dyn-greet"><b>{t.dyn.greet[slot]}</b><span>{t.dyn.ask}</span></div>}
        <OfferBanner offers={offers} names={itemNames} t={t} />
        {!table && !embed && <MyToken shopId={shopId} t={t} />}
        {!table && !embed && (shop.can_book || shop.wallet_on || shop.wallet_closed) && (
          <div className="cust-tiles">
            {(shop.wallet_on || shop.wallet_closed) && <WalletButton shop={shop} t={t} returnTopup={walletReturn} />}
            {shop.can_book && <ReserveTable shop={shop} t={t} lang={lang} />}
          </div>
        )}
        {remote && !browse && <p className="night-note" role="status">💬 {t.fromWa}</p>}
        {shop.night && !browse && <p className="night-note" role="status">🌙 {t.nightNote(shop.night.extra, shop.night.until, shop.night.some)}</p>}
        {closedNow && (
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
            {!browse && favOn && <UsualBanner lines={usual} t={t} noteLabel={noteLabel} onReorder={reorder} />}
            {!browse && specials.length > 0 && (
              <section className="dyn-strip special">
                <h2>⭐ {t.special}</h2>
                <div className="dyn-strip-row">{specials.map((i) => mini(specials, i))}</div>
              </section>
            )}
            {!query && favItems.length > 0 && (
              <section className="dyn-strip">
                <h2>{t.dyn.favourites}</h2>
                <div className="dyn-strip-row">{favItems.map((i) => mini(favItems, i))}</div>
              </section>
            )}
            {!browse && !query && popItems.length > 0 && (
              <section className="dyn-strip hot">
                <h2>{t.dyn.popularNow}</h2>
                <div className="dyn-strip-row">{popItems.map((i) => mini(popItems, i))}</div>
              </section>
            )}
            {!browse && !query && O("tod") && suggested.length > 0 && (
              <section className="dyn-strip">
                <h2>{t.slot[suggest.slot]}</h2>
                <div className="dyn-strip-row">{suggested.map((i) => mini(suggested, i))}</div>
              </section>
            )}
            <div className="cust-sticky dyn-sticky">
              <div className={`search-box dyn-search${voice.listening ? " listening" : ""}`}>
                <span aria-hidden="true">🔍</span>
                <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder={voice.listening ? t.dyn.listening : t.search} aria-label={t.search} enterKeyHint="search" />
                {query && <button type="button" className="search-clear" onClick={() => setQuery("")} aria-label={t.clearSearch}>×</button>}
                {O("voice") && voice.supported && (
                  <button type="button" className={`dyn-mic${voice.listening ? " on" : ""}`} onClick={voice.listening ? voice.stop : voice.start} aria-label={t.dyn.voice} aria-pressed={voice.listening}>🎤</button>
                )}
              </div>
              {voice.failed && !voice.listening && O("voice") && <p className="dyn-voice-no" role="status">{t.dyn.voiceNo}</p>}
              {(chips.length > 0 || shopFilters.length > 0 || (!filtersOn && hasDiet)) && (
                <div className="dyn-chips" role="group" aria-label="Filters">
                  {!filtersOn && hasDiet && <>
                    <button type="button" className="dyn-chip" aria-pressed={diet === "veg"} onClick={() => setDiet(diet === "veg" ? "" : "veg")}><DietMark diet="veg" /> {t.vegOnly}</button>
                    <button type="button" className="dyn-chip" aria-pressed={diet === "nonveg"} onClick={() => setDiet(diet === "nonveg" ? "" : "nonveg")}><DietMark diet="nonveg" /> {t.nonVegOnly}</button>
                  </>}
                  {chips.map((c) => <button key={c.id} type="button" className="dyn-chip" aria-pressed={c.on} onClick={c.tap}>{c.label}</button>)}
                  {shopFilters.map((f) => <button key={f.id} type="button" className="dyn-chip" aria-pressed={tag === f.id} onClick={() => setTag(tag === f.id ? "" : f.id)}>{f.label}</button>)}
                </div>
              )}
              {!query && showCats && (
                <div className="dyn-cats">
                  {sectioned
                    ? sections.map((x, k) => <button key={x.c} type="button" className={`dyn-cat${(activeCat || sections[0]?.c) === x.c ? " on" : ""}`}
                        onClick={() => { setActiveCat(x.c); secRefs.current[k]?.scrollIntoView({ behavior: anim ? "smooth" : "auto", block: "start" }); }}>{x.c}<small>{x.list.length}</small></button>)
                    : cats.map((c) => <button key={c} type="button" className={`dyn-cat${c === cat ? " on" : ""}`} aria-pressed={c === cat} onClick={() => setCat(c)}>{c === "All" ? t.all : c}</button>)}
                </div>
              )}
            </div>
            {query && flat.length === 0 && <p className="card muted" style={{ textAlign: "center" }}>{t.noMatch(query.trim())}</p>}
            {!query && flat.length === 0 && (tag || diet || quickF || cat !== "All") && (
              <p className="card muted" style={{ textAlign: "center" }}>🔍 <button type="button" className="dyn-chip" onClick={() => { setTag(""); setDiet(""); setQuickF(""); setCat("All"); }}>{t.all}</button></p>
            )}
            {sections.map((x, k) => (
              <section key={x.c || "all"} className="dyn-sec" data-cat={x.c} ref={(el) => { if (sectioned) secRefs.current[k] = el; }}>
                {sectioned && <h2 className="dyn-sec-title">{x.c} <small>{t.dyn.items(x.list.length)}</small></h2>}
                <div className={`dyn-grid${big ? " big" : ""}`}>{x.list.map(card(x.list))}</div>
              </section>
            ))}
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
      {toast && <div className="dyn-toast" role="status" aria-live="polite">{toast}</div>}
      {!browse && <CartBar count={count} total={total} t={t} onOpen={() => { setAutoPay(false); setCartOpen(true); }}
        onPay={!table ? () => { setAutoPay(true); setCartOpen(true); } : null} />}
      {upi && (
        <UpiPicker links={upi.links} amount={rupees(upi.amount)} t={t}
          onOpened={() => router.push(upi.tokenUrl)}
          onFallback={async () => { const c = upi.cashfree; setUpi(null); await openCashfreeCheckout(c); }}
          onClose={() => router.push(upi.tokenUrl)} />
      )}
      {sheetAt && (
        <ItemSheet list={sheetAt.list} start={sheetAt.index} t={t} noteLabel={noteLabel} withOptions={withOptions} browse={browse} pairs={pairsFor}
          onClose={() => setSheetAt(null)}
          onAdd={(item, notes, qty, el) => { addLine(item.id, notes, qty); addFx(item, el, qty); setSheetAt(null); }}
          onAddPair={(item, el) => { addLine(item.id, [], 1); addFx(item, el); }} />
      )}
      {customizing && (
        <CustomizeSheet item={customizing} t={t} noteLabel={noteLabel} onClose={() => setCustomizing(null)}
          onAdd={(notes, qty) => { addLine(customizing.id, notes, qty); setCustomizing(null); }} />
      )}
      {cartOpen && (
        <CartSheet shop={shop} table={table} remote={remote} lines={lines} t={t} noteLabel={noteLabel} onChange={changeLine}
          autoPay={autoPay} onClose={() => { setCartOpen(false); setAutoPay(false); }} onPaid={onPaid} onSoldOut={removeSoldOut}
          offers={offers}
          upsellItem={O("combo") ? upsellItem : null} onAddUpsell={() => upsellItem && addLine(upsellItem.id, [], 1)} />
      )}
    </main>
  );
}
