"use client";
import { useEffect, useState } from "react";

// ☀️ / 🌙 on the customer menu: light is the default; dark is remembered on this phone.
export default function ThemeToggle({ label = "Theme" }) {
  const [dark, setDark] = useState(false);
  useEffect(() => { setDark(document.documentElement.classList.contains("pt-dark")); }, []);
  const flip = () => {
    const next = !dark;
    setDark(next);
    document.documentElement.classList.toggle("pt-light", !next);
    document.documentElement.classList.toggle("pt-dark", next);
    try { localStorage.setItem("pt_theme", next ? "dark" : "light"); } catch {}
  };
  return (
    <button type="button" className="cust-icon-btn cust-theme" onClick={flip} aria-label={label} aria-pressed={dark} title={label}>
      {dark ? "☀️" : "🌙"}
    </button>
  );
}
