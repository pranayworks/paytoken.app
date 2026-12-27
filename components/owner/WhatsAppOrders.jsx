"use client";
import { useEffect, useState } from "react";
import { useTr } from "@/components/owner/OwnerShell";
import { supabaseBrowser } from "@/lib/supabaseBrowser";
import { MOBILE, menuLink, autoReplyText, quickReplies, mapsLinkFor } from "@/lib/waOrder";
import { hoursText } from "@/lib/hours";

// Owner Settings: Order on WhatsApp (plan feature "wa_order").
// The shop's WhatsApp number goes on every token ("Next time, order on WhatsApp"), and the owner sets an
// automatic reply in WhatsApp Business with the menu link, so a customer who sends "Hi" gets the menu.
export default function WhatsAppOrders({ shop, onChange }) {
  const tr = useTr();
  const [v, setV] = useState(shop.wa_order_phone || "");
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState("");
  const [site, setSite] = useState("");
  useEffect(() => setSite(window.location.origin), []);
  if (!("wa_order_phone" in shop)) return null; // database update 048 not run yet
  const link = site ? menuLink(site, shop) : "";
  const reply = link ? autoReplyText(link) : "";

  const save = async (e) => {
    e.preventDefault();
    const n = v.replace(/\D/g, "").replace(/^91(?=\d{10}$)/, "");
    if (n && !MOBILE.test(n)) return setMsg(tr("Enter the 10-digit WhatsApp number, e.g. 9876543210."));
    setBusy(true);
    const { error } = await supabaseBrowser().from("shops").update({ wa_order_phone: n || null }).eq("id", shop.id);
    setBusy(false);
    setMsg(error ? tr("Could not save. Please try again.") : n ? tr("Saved. Customers now see \"Order on WhatsApp\" on their token. Set the automatic reply below.") : tr("Removed."));
    if (!error) { setV(n); onChange?.(); }
  };
  const copy = async (what, text) => {
    try { await navigator.clipboard.writeText(text); setCopied(what); setTimeout(() => setCopied(""), 2500); } catch { setCopied(""); }
  };
  const replies = link ? quickReplies({ link, hoursLine: hoursText(shop), mapsLink: mapsLinkFor(shop) }) : [];

  return (
    <form className="card" onSubmit={save} style={{ display: "grid", gap: 10 }}>
      <strong>💬 {tr("Order on WhatsApp")}</strong>
      <span className="muted" style={{ fontSize: 14 }}>{tr("After paying, customers see \"Next time, order on WhatsApp\" with your number. When they send \"Hi\", they get your menu link, pick when they'll come, pay online, and the order shows on your counter screen with their arrival time.")}</span>
      <label style={{ fontSize: 14, fontWeight: 600 }}>{tr("Your shop's WhatsApp number")}
        <div className="row" style={{ gap: 8, marginTop: 4 }}>
          <input value={v} onChange={(e) => setV(e.target.value.replace(/[^\d+ ]/g, "").slice(0, 15))} inputMode="numeric" placeholder="9876543210" aria-label={tr("Your shop's WhatsApp number")} style={{ flex: "1 1 180px" }} />
          <button className="btn btn-red" disabled={busy}>{busy ? tr("Saving…") : tr("Save")}</button>
        </div>
      </label>
      {msg && <p role="status" className="muted" style={{ margin: 0 }}>{msg}</p>}
      {MOBILE.test(shop.wa_order_phone || "") && reply && (
        <div style={{ display: "grid", gap: 8, fontSize: 14 }}>
          <strong>{tr("Set the automatic reply (one time, 2 minutes)")}</strong>
          <ol style={{ margin: 0, paddingLeft: 20, display: "grid", gap: 4 }}>
            <li>{tr("Use the WhatsApp Business app on this number (free on Play Store / App Store).")}</li>
            <li>{tr("Open Tools (or Settings → Business tools) → Away message → turn on Send away message.")}</li>
            <li>{tr("Paste the message below, set Schedule to \"Always send\" and Recipients to \"Everyone\", then Save.")}</li>
            <li>{tr("Also paste it in Greeting message, so first-time customers get it too.")}</li>
          </ol>
          <pre style={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere", fontFamily: "inherit", background: "#f6f6f6", padding: 10, borderRadius: 8, margin: 0, fontSize: 14 }}>{reply}</pre>
          <button type="button" className="btn btn-soft" onClick={() => copy("auto", reply)} style={{ justifySelf: "start" }}>{copied === "auto" ? tr("Copied ✓") : tr("Copy message")}</button>
          <span className="muted" style={{ fontSize: 13 }}>{tr("WhatsApp sends this reply at most once every 8 hours to the same customer, and only while your phone has internet.")}</span>

          <strong style={{ marginTop: 8 }}>{tr("Quick replies (send with one tap in chats)")}</strong>
          <span className="muted" style={{ fontSize: 13 }}>{tr("In WhatsApp Business: Tools → Quick replies → + . Paste a message and set the shortcut shown (like /menu). In any chat, type / and tap it.")}</span>
          <div style={{ display: "grid", gap: 8 }}>
            {replies.map((r) => (
              <div key={r.key} className="quick-reply" style={{ border: "1px solid #e6e6e6", borderRadius: 8, padding: 8, display: "grid", gap: 6 }}>
                <span><strong>/{r.key}</strong> · {tr(r.label)}</span>
                <span className="muted" style={{ fontSize: 13, whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>{r.text}</span>
                <button type="button" className="btn btn-soft" onClick={() => copy(r.key, r.text)} style={{ justifySelf: "start", minHeight: 32 }}>{copied === r.key ? tr("Copied ✓") : tr("Copy")}</button>
              </div>
            ))}
          </div>
        </div>
      )}
    </form>
  );
}
