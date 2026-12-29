"use client";
import { useEffect, useRef, useState } from "react";
import { unlockSound, soundReady, playChime, keepScreenOn, releaseScreen } from "@/lib/kotAlert";
import { useTr } from "@/components/owner/OwnerShell";

// The "turn on sound" bar and the ringing "New order" banner for the KOT screen.
// `pending` is the list of new paid tokens staff haven't acknowledged yet.
export default function NewOrderAlert({ pending, onSeen }) {
  const tr = useTr();
  const [soundOn, setSoundOn] = useState(false);
  const [awake, setAwake] = useState(false);
  const ringing = pending.length > 0;
  const title = useRef("");

  const turnOn = async () => {
    setSoundOn(unlockSound());
    playChime(); // test ring, so staff know the volume is right
    setAwake(await keepScreenOn());
  };

  // Ring now and every 5 seconds until staff tap "Seen" (max 2 minutes).
  useEffect(() => {
    if (!ringing) return undefined;
    playChime();
    let n = 0;
    const id = setInterval(() => { if (++n <= 24) playChime(); }, 5000);
    return () => clearInterval(id);
  }, [ringing, pending.length]);

  // Flash the browser tab title while ringing.
  useEffect(() => {
    if (!ringing) return undefined;
    title.current ||= document.title;
    let on = false;
    const msg = `🔔 ${tr("New order")} ${pending.map((t) => "#" + t).join(", ")}`;
    const id = setInterval(() => { on = !on; document.title = on ? msg : title.current; }, 1000);
    return () => { clearInterval(id); document.title = title.current; };
  }, [ringing, pending, tr]);

  // Re-take the screen lock when staff come back to the tab (browsers drop it when hidden).
  useEffect(() => {
    const again = async () => { if (soundOn && document.visibilityState === "visible") setAwake(await keepScreenOn()); };
    document.addEventListener("visibilitychange", again);
    return () => { document.removeEventListener("visibilitychange", again); releaseScreen(); };
  }, [soundOn]);

  return (
    <>
      {!(soundOn && soundReady()) ? (
        <button onClick={turnOn} className="kot-sound-btn">
          🔔 {tr("Turn on order sound")}
        </button>
      ) : (
        <p className="muted" style={{ fontSize: 13, margin: "0 0 10px" }}>
          🔔 {tr("Order sound is on")}{awake ? tr(" · screen will stay on") : ""}. {tr("Keep the phone's media volume up.")}
        </p>
      )}
      {ringing && (
        <div role="alert" className="ring-banner">
          <span>🔔 {tr("New order")} {pending.map((t) => "#" + t).join(", ")}</span>
          <button className="btn-soft" onClick={onSeen} style={{ minHeight: 48, fontSize: 17 }}>{tr("Seen ✓")}</button>
        </div>
      )}
    </>
  );
}
