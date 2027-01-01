"use client";
import { useEffect, useRef, useState } from "react";
import { REQUESTS, REQUEST_ICONS, NOTE_MAX, cleanRequests, cleanRequestNote } from "@/lib/requests";
import { getPushSub } from "@/lib/pushClient";
import Sheet from "@/components/customer/Sheet";
import { pointsRules, pointsUse, pointsEarned } from "@/lib/pointsMath";
import { bestOffer } from "@/lib/offers";
import { rupees } from "@/lib/format";
import Upsell from "@/components/customer/Upsell";
import { PinInput } from "@/components/customer/WalletSheet";
import { errorText } from "@/lib/i18n";
import { hasFeature } from "@/lib/features";
import { pickupSlots, slotLabel, ARRIVE_CHOICES } from "@/lib/schedule";

const isMobile = (p) => /^[6-9]\d{9}$/.test(p);

// Cart preview: change quantities, remove items, then pay.
export default function CartSheet({ shop, table = null, remote = false, lines, t, noteLabel, onChange, onClose, onPaid, upsellItem, onAddUpsell, onSoldOut, autoPay = false, offers = [] }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [phone, setPhone] = useState("");
  // Online payment off at this shop (its Cashfree account has a problem): the customer pays at the counter.
  const [payOff, setPayOff] = useState(!!shop.online_pay_down);
  const cashAllowed = shop.allow_cash !== false || payOff;
  const [method, setMethod] = useState(shop.online_pay_down ? "cash" : "upi"); // "upi" | "cash" | "wallet"
  // Dine-in: orders from a table go on its running bill; the table pays once at the end.
  const dineIn = !!table && shop.dine_in === true;
  // The shop's prepaid wallet: phone + 4-digit PIN (the PIN is never saved on the phone).
  const walletOn = !dineIn && shop.wallet_on === true;
  const payWallet = walletOn && method === "wallet";
  const [wPin, setWPin] = useState("");
  // Wallet already open on this phone (from the 👛 Wallet sheet): show the balance before paying.
  const [wBal, setWBal] = useState(null);
  useEffect(() => {
    if (!payWallet) return;
    let saved = null;
    try { saved = JSON.parse(sessionStorage.getItem(`pt_wallet_${shop.id}`) || "null"); } catch {}
    if (saved?.ph && !phone) setPhone(saved.ph);
    if (!saved?.p || Date.now() - saved.at > 19 * 60000) return;
    fetch(`/api/shops/${shop.id}/wallet`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "view", pass: saved.p }) })
      .then((r) => (r.ok ? r.json() : null)).then((j) => { if (j) setWBal(j.balance); }).catch(() => {});
  }, [payWallet, shop.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const payCash = cashAllowed && !payWallet && (method === "cash" || payOff);
  const needsPhone = !dineIn && shop.payment_mode === "cashfree" && !payCash && !payWallet;
  const subtotal = lines.reduce((s, l) => s + l.qty * l.item.price, 0);
  // Name on each cup (optional): who an item is for. Printed on the counter slip.
  const [names, setNames] = useState({});
  const [naming, setNaming] = useState("");
  // Rewards (if the shop has them): progress for this phone, and the free item on the Nth order.
  const loyaltyOn = !dineIn && Number(shop.loyalty_every) > 0;
  const comebackOn = !dineIn && Number(shop.comeback_off) > 0;
  const pointsOn = !dineIn && shop.points_on === true;
  const rewardsOn = loyaltyOn || comebackOn || pointsOn;
  const [reward, setReward] = useState(null);
  useEffect(() => {
    if (!rewardsOn || !isMobile(phone)) { setReward(null); return; }
    let live = true;
    fetch(`/api/shops/${shop.id}/loyalty?phone=${phone}`).then((r) => (r.ok ? r.json() : null)).then((d) => live && setReward(d?.on ? d : null)).catch(() => {});
    return () => { live = false; };
  }, [rewardsOn, phone, shop.id]);
  const cheapest = Math.min(...lines.map((l) => l.item.price).filter((p) => p > 0));
  const freeItem = reward?.freeNow && Number.isFinite(cheapest) ? Math.min(subtotal, reward.cap > 0 ? Math.min(cheapest, reward.cap) : cheapest) : 0;
  const comebackOff = reward?.comeback > 0 ? Math.min(subtotal, reward.comeback) : 0;
  const rewardOff = Math.max(freeItem, comebackOff); // same rule as the server: the bigger one, never both
  // Offers & festivals: the same best offer the server will use (the server always has the last word).
  const best = dineIn ? { offer: null, off: 0 } : bestOffer(offers, lines.map((l) => ({ item_id: l.item.id, qty: l.qty, price: l.item.price })));
  const offerOff = best.offer ? (best.offer.stack ? Math.min(subtotal, rewardOff + best.off) - rewardOff : Math.max(0, best.off - rewardOff)) : 0;
  const discount = Math.min(subtotal, rewardOff + offerOff);
  // Reward points: spendable only on a phone that ordered here before with this number (its pass, kept on the phone).
  const rules = pointsRules(shop);
  const [usePts, setUsePts] = useState(false);
  const [pass, setPass] = useState("");
  useEffect(() => { try { const v = JSON.parse(localStorage.getItem(`pt_ppass_${shop.id}`) || "null"); setPass(v && v.ph === phone ? v.pass : ""); } catch { setPass(""); } }, [shop.id, phone]);
  const pts = pointsOn ? reward?.points : null;
  const ptsUse = pts && pass ? pointsUse(pts.balance, subtotal - discount, rules) : { points: 0, off: 0 };
  const pointsOff = usePts ? ptsUse.off : 0;
  const allOff = discount + pointsOff;
  // Tip for the staff (shop's choice): ₹5 / ₹10 / ₹20 on top, never on a table bill.
  const tipsOn = shop.tips_on === true && !dineIn;
  const [tip, setTip] = useState(0);
  const total = subtotal - allOff + (tipsOn && subtotal - allOff > 0 ? tip : 0);
  // Order for later (some plans): pick a time later today. Not for table orders: those are eaten now.
  // Orders from WhatsApp (remote): the customer is away, so "On my way" is picked for them (they can change it).
  const canLater = !table && (hasFeature(shop, "schedule") || (remote && hasFeature(shop, "wa_order")));
  const [when, setWhen] = useState(remote && canLater ? "way" : "now"); // "now" | "way" (on my way) | "later"
  // "Need anything?" (spoon, tissue…): only for WhatsApp orders, optional, one tap each; a short note behind ✏️.
  const askNeeds = remote && !table;
  // "Add to my token #42": this phone already has a token today that isn't collected yet, so the new items can
  // join it (same token, collected together). On by default; the customer can choose a new token instead.
  const [myTok, setMyTok] = useState(null); // { id, c, token }
  const [joinTok, setJoinTok] = useState(true);
  useEffect(() => {
    if (table) return;
    let saved;
    try { saved = JSON.parse(localStorage.getItem(`pt_tok_${shop.id}`) || "null"); } catch {}
    const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date());
    if (!saved?.id || saved.day !== today) return;
    let live = true;
    fetch(`/api/orders/${saved.id}?c=${encodeURIComponent(saved.c)}`, { cache: "no-store" }).then((r) => (r.ok ? r.json() : null))
      .then((d) => { if (live && d?.status === "paid" && d.token && !d.dineIn && !d.table) setMyTok({ id: saved.id, c: saved.c, token: d.token }); }).catch(() => {});
    return () => { live = false; };
  }, [shop.id, table]);
  const [needs, setNeeds] = useState([]);
  const [needNote, setNeedNote] = useState("");
  const [noteOpen, setNoteOpen] = useState(false);
  const toggleNeed = (r) => setNeeds((cur) => cur.includes(r) ? cur.filter((x) => x !== r) : [...cur, r]);
  const [arrive, setArrive] = useState(10);
  const [slots, setSlots] = useState([]);
  const [slot, setSlot] = useState("");
  useEffect(() => {
    if (!canLater) return;
    const list = pickupSlots(shop).map((d) => d.toISOString());
    setSlots(list);
    setSlot((s) => (list.includes(s) ? s : list[0] || ""));
  }, [canLater, shop, when]);
  const later = canLater && when === "later" && !!slot;

  // The phone number is asked once, then remembered on this phone (shown as "📱 98…10 · Change").
  const [savedPhone, setSavedPhone] = useState(false);
  useEffect(() => {
    try { const p = localStorage.getItem("nk_phone") || ""; setPhone(p); setSavedPhone(isMobile(p)); } catch {}
  }, []);

  const [locating, setLocating] = useState(false);
  // GPS guard: ask the phone where it is (only when the shop has it on). The position is checked, never saved.
  const where = () => new Promise((resolve) => {
    if (!shop.geoGuard) return resolve(undefined);
    if (!navigator.geolocation) return resolve(null);
    navigator.geolocation.getCurrentPosition(
      (p) => resolve({ lat: p.coords.latitude, lng: p.coords.longitude, acc: Math.round(p.coords.accuracy || 0) }),
      () => resolve(null),
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 120000 },
    );
  });
  // Speed: if the phone already allowed location for this site, find it while the customer looks at the cart,
  // so "Pay" doesn't wait for GPS. (Never asks for permission before the Pay tap.)
  // Back from Cashfree with the phone's back button: the page may come back from memory still "busy". Reset it.
  useEffect(() => {
    const back = (e) => { if (e.persisted) setBusy(false); };
    window.addEventListener("pageshow", back);
    return () => window.removeEventListener("pageshow", back);
  }, []);
  const early = useRef(null);
  useEffect(() => {
    if (!shop.geoGuard || early.current || !navigator.permissions?.query) return;
    navigator.permissions.query({ name: "geolocation" }).then((st) => { if (st.state === "granted" && !early.current) early.current = where(); }).catch(() => {});
  }, [shop.geoGuard]); // eslint-disable-line react-hooks/exhaustive-deps

  // One tap: "Pay ₹X" on the cart bar, or "Same as last time", pays straight away when nothing else is needed.
  const autoDone = useRef(false);
  useEffect(() => {
    if (!autoPay || remote || autoDone.current || busy) return; // from WhatsApp: they choose a time first
    if (needsPhone && !isMobile(phone)) return; // waits until the saved number is read; if none, the customer types it
    autoDone.current = true;
    pay();
  }, [autoPay, phone, needsPhone]); // eslint-disable-line react-hooks/exhaustive-deps

  const pay = async () => {
    if (needsPhone && !isMobile(phone)) return setError(t.phoneBad);
    if (payWallet && !isMobile(phone)) return setError(t.phoneBad);
    if (payWallet && !/^\d{4}$/.test(wPin)) return setError(t.wl.pinBad);
    setBusy(true);
    setError("");
    try {
      let loc;
      if (shop.geoGuard) {
        setLocating(true);
        loc = await (early.current || where());
        early.current = null; // a fresh one next time
        setLocating(false);
        const outsideOk = canLater && (later || when === "way") && !payCash && !dineIn;
        if (!loc && !outsideOk) throw new Error(t.err.needLocation);
      }
      if (needsPhone || payWallet || ((rewardsOn || shop.waReady) && isMobile(phone))) try { localStorage.setItem("nk_phone", phone); } catch {}
      // Ask for the "ready" alert now (part of the Pay tap), so it arrives even after they switch apps. But never
      // make paying wait for it: if it isn't ready in under a second, the order goes without it and the token page
      // turns the alert on by itself once the phone has allowed alerts.
      // Started now (the phone only shows the "allow alerts" question during a tap), but Pay doesn't wait for it:
      // the token page turns the alert on by itself once alerts are allowed.
      if (!dineIn) { try { localStorage.setItem("pt_alert_auto", "1"); } catch {} getPushSub().catch(() => {}); }
      const pushSub = null;
      const body = {
          shopId: shop.id,
          pay: dineIn ? "table" : payWallet ? "wallet" : payCash ? "cash" : "upi",
          ...(payWallet ? { wallet: { phone, pin: wPin } } : {}),
          phone: needsPhone ? phone : undefined,
          rewardPhone: !needsPhone && rewardsOn && isMobile(phone) ? phone : undefined,
          ...(tipsOn && tip ? { tip } : {}),
          ...(pointsOn && usePts && ptsUse.points > 0 && pass ? { usePoints: true, pointsPass: pass } : {}),
          notifyPhone: !needsPhone && !rewardsOn && shop.waReady && isMobile(phone) ? phone : undefined,
          table: table || undefined,
          pickupAt: later ? slot : undefined,
          arriveIn: canLater && when === "way" ? arrive : undefined,
          loc: loc || undefined,
          ...(myTok && joinTok ? { addTo: { orderId: myTok.id, code: myTok.c } } : {}),
          ...(askNeeds && needs.length ? { requests: cleanRequests(needs) } : {}),
          ...(askNeeds && cleanRequestNote(needNote) ? { requestNote: cleanRequestNote(needNote) } : {}),
          ...(pushSub ? { pushSub } : {}),
          lines: lines.map((l) => ({ itemId: l.item.id, qty: l.qty, notes: l.notes, ...(names[l.key]?.trim() ? { who: names[l.key].trim() } : {}) })),
      };
      // A phone switching between Wi-Fi and mobile data can drop the request ("Failed to fetch"). A UPI order is
      // only paid once, so it's safe to try once more by itself; cash orders aren't retried (no double tokens).
      const send = () => fetch("/api/orders", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      let res;
      try { res = await send(); } catch (e) {
        if (body.pay !== "upi") throw e;
        await new Promise((r) => setTimeout(r, 1500));
        res = await send();
      }
      const order = await res.json().catch(() => ({ error: t.err.payFailed }));
      if (res.ok && order.pointsPass && isMobile(phone)) try { localStorage.setItem(`pt_ppass_${shop.id}`, JSON.stringify({ ph: phone, pass: order.pointsPass })); } catch {}
      if (!res.ok) {
        const gone = Array.isArray(order.soldOut) ? order.soldOut : [];
        if (gone.length && onSoldOut) onSoldOut(gone);
        if (order.code === "payDown") { setPayOff(true); setMethod("cash"); }
        const names = lines.filter((l) => gone.includes(l.item.id)).map((l) => l.item.name).filter((n, i, a) => a.indexOf(n) === i).join(", ");
        throw new Error(errorText(t, order, names));
      }
      if (order.mode === "cash" || order.mode === "table" || order.mode === "wallet") return await onPaid(order, {}); // token straight away; pay at the counter / end
      if (order.mode === "phonepe") return await onPaid(order, { redirect: order.redirectUrl });
      if (order.mode === "cashfree") return await onPaid(order, { cashfree: { paymentSessionId: order.paymentSessionId, env: order.cashfreeEnv } });
      const r = await fetch(`/api/orders/${order.orderId}/test-pay`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ code: order.code }),
      });
      if (!r.ok) throw new Error(t.err.payFailed);
      await onPaid(order, {});
    } catch (e) {
      // The browser's own words for a dropped connection ("Failed to fetch", "Load failed", "NetworkError…").
      setError(e instanceof TypeError || /failed to fetch|load failed|networkerror/i.test(e?.message || "") ? t.err.network : e.message);
      setBusy(false);
      setLocating(false);
    }
  };

  return (
    <Sheet title={t.yourCart} onClose={onClose} busy={busy} closeLabel={t.close}>
      {lines.length === 0 ? (
        <p className="muted">{t.empty}</p>
      ) : (
        <ul style={{ listStyle: "none", padding: 0, margin: 0 }}>
          {lines.map((l) => (
            <li key={l.key} className="row" style={{ justifyContent: "space-between", padding: "10px 0", borderBottom: "1px dashed var(--line)", flexWrap: "nowrap" }}>
              <div>
                <div style={{ fontWeight: 700 }}>{l.item.name}</div>
                {l.notes.length > 0 && <div className="notes">{l.notes.map(noteLabel).join(" · ")}</div>}
                <div className="muted" style={{ fontSize: 14 }}>{rupees(l.item.price)} × {l.qty} = <strong>{rupees(l.qty * l.item.price)}</strong></div>
                {naming === l.key ? (
                  <input className="cup-name" autoFocus maxLength={20} value={names[l.key] || ""} placeholder={t.cupNameHint} aria-label={t.cupName}
                    onChange={(e) => setNames({ ...names, [l.key]: e.target.value })} onBlur={() => setNaming("")} onKeyDown={(e) => e.key === "Enter" && setNaming("")} />
                ) : (
                  <button type="button" className="cup-name-btn" disabled={busy} onClick={() => setNaming(l.key)}>
                    {names[l.key]?.trim() ? `👤 ${names[l.key].trim()} ✎` : `+ ${t.cupName}`}
                  </button>
                )}
              </div>
              <div className="row" style={{ gap: 6, flexWrap: "nowrap" }}>
                <button className="btn-soft" style={{ width: 40, minHeight: 40, padding: 0, fontSize: 20 }} disabled={busy}
                  onClick={() => onChange(l.key, -1)} aria-label={l.qty === 1 ? `${t.remove} ${l.item.name}` : t.oneLess(l.item.name)}>
                  {l.qty === 1 ? "🗑" : "−"}
                </button>
                <span style={{ minWidth: 20, textAlign: "center", fontWeight: 800 }}>{l.qty}</span>
                <button className="btn-soft" style={{ width: 40, minHeight: 40, padding: 0, fontSize: 20 }} disabled={busy}
                  onClick={() => onChange(l.key, 1)} aria-label={t.oneMore(l.item.name)}>+</button>
              </div>
            </li>
          ))}
        </ul>
      )}
      <Upsell item={upsellItem} t={t} onAdd={onAddUpsell} disabled={busy} />
      <div className="row" style={{ justifyContent: "space-between", fontWeight: 800, fontSize: 20, margin: "14px 0 6px" }}>
        <span>{t.total}</span><span>{allOff > 0 ? <><s className="muted" style={{ fontWeight: 400, fontSize: 16 }}>{rupees(subtotal)}</s> {rupees(total)}</> : rupees(total)}</span>
      </div>
      {tipsOn && subtotal - discount > 0 && (
        <div className="tip-row" role="group" aria-label={t.tipQ}>
          <span>💚 {t.tipQ}</span>
          {[0, 5, 10, 20].map((v) => <button key={v} type="button" className={tip === v ? "on" : ""} onClick={() => setTip(v)}>{v ? `₹${v}` : t.tipNo}</button>)}
        </div>
      )}
      {pts && ptsUse.points > 0 && (
        <label className={`pts-use${usePts ? " on" : ""}`}>
          <input type="checkbox" checked={usePts} onChange={(e) => setUsePts(e.target.checked)} disabled={busy} />
          <span>🎁 {t.pts.use(ptsUse.points, rupees(ptsUse.off))}<small>{t.pts.have(pts.balance)}</small></span>
        </label>
      )}
      {offerOff > 0 && <p className="reward-free offer-saved" role="status">{t.offer.saved(best.offer.name, rupees(best.offer.stack ? best.off : discount))}</p>}
      {rewardOff > 0 && (best.offer?.stack || !offerOff) && <p className="reward-free" role="status">🎉 {comebackOff >= freeItem ? t.comebackFree(rupees(rewardOff)) : t.rewardFree(rupees(rewardOff))}</p>}
      {canLater && (
        <fieldset className="when-choice" disabled={busy}>
          <legend>{t.whenReady}</legend>
          <div className="row">
            <button type="button" className={when === "now" ? "btn-ok" : "btn-soft"} aria-pressed={when === "now"} onClick={() => setWhen("now")}>{t.now}</button>
            <button type="button" className={when === "way" ? "btn-ok" : "btn-soft"} aria-pressed={when === "way"} onClick={() => setWhen("way")}>🛵 {t.onWay}</button>
            <button type="button" className={when === "later" ? "btn-ok" : "btn-soft"} aria-pressed={when === "later"} onClick={() => setWhen("later")} disabled={!slots.length}>⏰ {t.later}</button>
          </div>
          {when === "way" && (
            <div style={{ display: "grid", gap: 6 }}>
              <span style={{ fontSize: 14, fontWeight: 600 }}>{t.arriveQ}</span>
              <div className="row arrive-pick" role="group" aria-label={t.arriveQ}>
                {ARRIVE_CHOICES.map((n) => (
                  <button key={n} type="button" className={arrive === n ? "btn-ok" : "btn-soft"} aria-pressed={arrive === n} onClick={() => setArrive(n)}>{t.mins(n)}</button>
                ))}
              </div>
              <p className="muted" style={{ margin: 0, fontSize: 13 }}>{t.onWayNote}</p>
            </div>
          )}
          {when === "later" && slots.length > 0 && (
            <label style={{ fontSize: 14, fontWeight: 600 }}>{t.pickTime}
              <select value={slot} onChange={(e) => setSlot(e.target.value)} style={{ marginTop: 4 }}>
                {slots.map((s) => <option key={s} value={s}>{slotLabel(s)}</option>)}
              </select>
            </label>
          )}
          {!slots.length && <p className="muted" style={{ margin: 0, fontSize: 13 }}>{t.noSlots}</p>}
        </fieldset>
      )}
      {myTok && (
        <fieldset className="join-token" disabled={busy}>
          <legend>🎟️ {t.joinTitle(myTok.token)}</legend>
          <label className={joinTok ? "on" : ""}><input type="radio" name="jointok" checked={joinTok} onChange={() => setJoinTok(true)} /> {t.joinSame(myTok.token)}</label>
          <label className={!joinTok ? "on" : ""}><input type="radio" name="jointok" checked={!joinTok} onChange={() => setJoinTok(false)} /> {t.joinNew}</label>
        </fieldset>
      )}
      {askNeeds && (
        <fieldset className="need-any" disabled={busy}>
          <legend>{t.needAny}</legend>
          <div className="need-chips" role="group" aria-label={t.needAny}>
            {REQUESTS.map((r) => (
              <button key={r} type="button" className={needs.includes(r) ? "btn-ok" : "btn-soft"} aria-pressed={needs.includes(r)} onClick={() => toggleNeed(r)}>{REQUEST_ICONS[r]} {t.need[r]}</button>
            ))}
            <button type="button" className={noteOpen || needNote ? "btn-ok" : "btn-soft"} aria-expanded={noteOpen} onClick={() => setNoteOpen((v) => !v)}>✏️ {t.needNote}</button>
          </div>
          {noteOpen && <input type="text" maxLength={NOTE_MAX} value={needNote} onChange={(e) => setNeedNote(e.target.value)} placeholder={t.needNoteHint} aria-label={t.needNote} autoComplete="off" />}
        </fieldset>
      )}
      {payOff && !dineIn && !payWallet && <p className="pay-off" role="status">💵 {t.payDownNote}</p>}
      {!dineIn && ((cashAllowed && !payOff) || walletOn) && (
        <fieldset className="pay-choice" disabled={busy}>
          <legend>{t.payHow}</legend>
          {!payOff && (
            <label className={method === "upi" ? "on" : ""}>
              <input type="radio" name="pay" value="upi" checked={method === "upi"} onChange={() => setMethod("upi")} />
              <span><strong>📲 {t.payUpi}</strong><small>{t.payUpiSub}</small></span>
            </label>
          )}
          {walletOn && (
            <label className={method === "wallet" ? "on" : ""}>
              <input type="radio" name="pay" value="wallet" checked={method === "wallet"} onChange={() => setMethod("wallet")} />
              <span><strong>👛 {t.payWallet}</strong><small>{t.payWalletSub}</small></span>
            </label>
          )}
          {cashAllowed && (
            <label className={method === "cash" || (payOff && method !== "wallet") ? "on" : ""}>
              <input type="radio" name="pay" value="cash" checked={method === "cash" || (payOff && method !== "wallet")} onChange={() => setMethod("cash")} />
              <span><strong>💵 {t.payCash}</strong><small>{t.payCashSub}</small></span>
            </label>
          )}
        </fieldset>
      )}
      {payWallet && (
        <div className="wallet-pay">
          <label>{t.wl.phone}<input type="tel" inputMode="numeric" autoComplete="tel-national" maxLength={10} value={phone} disabled={busy}
            onChange={(e) => setPhone(e.target.value.replace(/\D/g, "").slice(0, 10))} placeholder="9876543210" /></label>
          <label>{t.walletPin}<PinInput value={wPin} onChange={setWPin} label={t.walletPin} disabled={busy} /></label>
          {wBal != null && <small className={wBal < total ? "err" : "muted"}>{t.wl.balance}: <b>₹{wBal.toLocaleString("en-IN")}</b>{wBal < total ? ` · ${t.walletLow}` : ""}</small>}
          <small className="muted">{t.walletNoneYet} {t.wl.forgot} {t.walletAskCounter}</small>
        </div>
      )}
      {!payWallet && (needsPhone || rewardsOn || (shop.waReady && !dineIn)) && (
        <label style={{ display: "block", margin: "6px 0 12px", fontSize: 14, fontWeight: 600 }}>
          {needsPhone ? t.phone : rewardsOn ? t.rewardPhone : t.waPhone}
          {savedPhone && isMobile(phone) ? (
            <span className="saved-phone">📱 {phone.slice(0, 2)}••••••{phone.slice(-2)} <button type="button" className="cup-name-btn" onClick={() => setSavedPhone(false)} disabled={busy}>{t.change}</button></span>
          ) : <input type="tel" inputMode="numeric" autoComplete="tel-national" maxLength={10} value={phone} disabled={busy}
            onChange={(e) => setPhone(e.target.value.replace(/\D/g, "").slice(0, 10))} placeholder="9876543210"
            style={{ width: "100%", marginTop: 4, fontSize: 18, letterSpacing: 1 }} />}
          {loyaltyOn && <span className="reward-note">{reward?.every ? (reward.freeNow ? t.rewardNow : t.rewardProgress(reward.count, reward.every)) : t.rewardHow(shop.loyalty_every)}</span>}
          {comebackOn && !comebackOff && <span className="reward-note">{t.comebackHow(rupees(shop.comeback_off), shop.comeback_days || 14)}</span>}
          {pointsOn && <span className="reward-note">🎁 {isMobile(phone) && pts ? t.pts.status(pts.balance, pointsEarned(total - (tipsOn ? tip : 0), rules)) : t.pts.how(rules.per100, rules.redeem, rupees(rules.value))}
            {pts && !pass && pts.balance >= rules.redeem && <><br />{t.pts.firstHere}</>}</span>}
        </label>
      )}
      <p className="muted" style={{ fontSize: 14, margin: "0 0 12px" }}>{dineIn ? t.payAtEnd : <>{later ? `${t.laterNote(slotLabel(slot))} ` : ""}{payCash ? t.cashNote : payWallet ? t.tokenNote : shop.payment_mode === "test" ? t.testPay : t.tokenNote}</>}</p>
      {shop.geoGuard && !dineIn && <p className="muted" style={{ fontSize: 13, margin: "0 0 10px" }}>{t.geoNote}</p>}
      {!dineIn && !payCash && !payWallet && shop.payment_mode === "cashfree" && <p className="verify-note">🛡️ {t.verifyPay(shop.name)}</p>}
      {error && <p className="err" role="alert">{error}</p>}
      {/* The moment Pay is tapped: a clear full-screen "opening payment" screen, so it never feels stuck. */}
      {busy && !locating && !dineIn && !payCash && !payWallet && shop.payment_mode === "cashfree" && (
        <div className="pay-opening" role="status" aria-live="assertive">
          <div className="pay-opening-box">
            <div className="pay-opening-lock" aria-hidden="true">🔒</div>
            <b>{t.dyn.openingPay}</b>
            <span>{rupees(total)} · UPI</span>
            <div className="pay-opening-bar" aria-hidden="true"><i /></div>
          </div>
        </div>
      )}
      <div className="row">
        <button className="btn-soft" onClick={onClose} disabled={busy}>{t.addMore}</button>
        <button className="btn-ok" style={{ flex: 1, fontSize: 17, minHeight: 50 }} onClick={pay} disabled={busy || !lines.length}>
          {locating ? t.locating : busy ? t.processing : dineIn ? t.sendKitchen(rupees(total)) : payWallet ? t.payWalletBtn(rupees(total)) : payCash ? t.placeCash(rupees(total)) : t.pay(rupees(total))}
        </button>
      </div>
    </Sheet>
  );
}
