"use client";
import { useState } from "react";
import { Sparkles } from "lucide-react";
import { supabaseBrowser } from "@/lib/supabaseBrowser";
import { useTr } from "@/components/owner/OwnerShell";
import { MENU_OPTS, menuOpt, cleanMenuOpts } from "@/lib/menuOpts";

// Settings → "Customer menu": the owner picks which parts of the new menu customers see.
export default function MenuStyle({ shop, onChange }) {
  const tr = useTr();
  const [opts, setOpts] = useState(() => cleanMenuOpts(shop.menu_opts));
  const [busy, setBusy] = useState("");
  const [msg, setMsg] = useState(null);
  if ((shop.role || "owner") !== "owner") return null;
  const ready = "menu_opts" in shop; // database update 067

  const flip = async (o) => {
    const next = { ...opts, [o.key]: !menuOpt({ menu_opts: opts }, o.key) };
    setBusy(o.key); setMsg(null);
    const { error } = await supabaseBrowser().from("shops").update({ menu_opts: cleanMenuOpts(next) }).eq("id", shop.id);
    setBusy("");
    if (error) return setMsg({ ok: false, text: tr(/column|schema/i.test(error.message) ? "This switch needs the latest database update. Ask Paytoken to run it." : "Could not save. Please try again.") });
    setOpts(next);
    setMsg({ ok: true, text: `${tr(o.label)}: ${next[o.key] ? tr("on") : tr("off")}` });
    onChange?.();
  };

  return (
    <section className="card shop-switches" id="menu-style">
      <h3 style={{ margin: 0, display: "flex", alignItems: "center", gap: 8 }}><Sparkles size={20} /> {tr("Customer menu")}</h3>
      <p className="muted" style={{ margin: 0, fontSize: 14 }}>{tr("Choose what customers see when they scan your QR. Changes show on their phones within a minute.")}</p>
      <a className="btn-soft btn" href={`/s/${shop.id}`} target="_blank" rel="noreferrer" style={{ justifySelf: "start" }}>👀 {tr("Open my menu")} ↗</a>
      {!ready && <p className="err" style={{ margin: 0 }}>{tr("This needs the latest database update. Ask Paytoken to run it.")}</p>}
      <div className="sw-group">
        {MENU_OPTS.map((o) => {
          const on = menuOpt({ menu_opts: opts }, o.key);
          return (
            <div key={o.key} className="sw-row">
              <div className="sw-text"><strong>{tr(o.label)}</strong><span>{tr(o.help)}</span></div>
              <button type="button" role="switch" aria-checked={on} aria-label={tr(o.label)} className={`sw${on ? " on" : ""}`} disabled={!ready || busy === o.key} onClick={() => flip(o)}><span /></button>
            </div>
          );
        })}
      </div>
      {msg && <p role="status" className={msg.ok ? "okmsg" : "err"} style={{ margin: 0 }}>{msg.text}</p>}
    </section>
  );
}
