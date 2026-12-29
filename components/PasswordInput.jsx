"use client";
import { useState } from "react";
import { Eye, EyeOff } from "lucide-react";

// A password box with an eye button to show / hide what was typed. Same props as <input>.
export default function PasswordInput({ style, className = "", showLabel = "Show password", hideLabel = "Hide password", ...props }) {
  const [show, setShow] = useState(false);
  return (
    <span className={`pw-wrap ${className}`} style={style}>
      <input {...props} type={show ? "text" : "password"} />
      <button type="button" className="pw-eye" onClick={() => setShow((v) => !v)} aria-label={show ? hideLabel : showLabel} aria-pressed={show} tabIndex={0}>
        {show ? <EyeOff size={18} /> : <Eye size={18} />}
      </button>
    </span>
  );
}
