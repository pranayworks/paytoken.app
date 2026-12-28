"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useTr } from "@/components/owner/OwnerShell";

const MAX_SRC = 2400; // big phone photos are scaled down first, so cropping stays fast

// Loads the picked photo, turned by `turns` quarter turns, into a canvas (the source for both preview and export).
async function sourceCanvas(file, turns) {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise((resolve, reject) => {
      const i = new Image();
      i.onload = () => resolve(i);
      i.onerror = () => reject(new Error("This file isn't a photo we can read. Please choose a JPG or PNG."));
      i.src = url;
    });
    const k = Math.min(1, MAX_SRC / Math.max(img.naturalWidth, img.naturalHeight));
    const w = Math.round(img.naturalWidth * k), h = Math.round(img.naturalHeight * k);
    const side = turns % 2 === 1;
    const c = document.createElement("canvas");
    c.width = side ? h : w; c.height = side ? w : h;
    const ctx = c.getContext("2d");
    ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, c.width, c.height);
    ctx.translate(c.width / 2, c.height / 2);
    ctx.rotate((turns * Math.PI) / 2);
    ctx.drawImage(img, -w / 2, -h / 2, w, h);
    return c;
  } finally { URL.revokeObjectURL(url); }
}

// Choose the part of the photo to show: drag to move, slider (or pinch / wheel) to zoom, ↻ to turn.
// aspect: width ÷ height of the final photo. outWidth: pixel width of the saved photo. onDone(blob) with a JPEG.
export default function ImageCropper({ file, aspect = 16 / 7, outWidth = 1600, title, onDone, onCancel, busy = false }) {
  const tr = useTr();
  const frame = useRef(null);
  const [src, setSrc] = useState(null);   // { canvas, url, w, h }
  const [turns, setTurns] = useState(0);
  const [zoom, setZoom] = useState(1);
  const [pos, setPos] = useState({ x: 0, y: 0 }); // top-left of the photo inside the frame, in frame pixels
  const [box, setBox] = useState({ w: 0, h: 0 });
  const [err, setErr] = useState("");
  const drag = useRef(null);
  const pinch = useRef(null);

  useEffect(() => {
    let live = true;
    sourceCanvas(file, turns).then((c) => { if (live) { setSrc({ canvas: c, url: c.toDataURL("image/jpeg", 0.85), w: c.width, h: c.height }); setZoom(1); } })
      .catch((e) => live && setErr(e.message));
    return () => { live = false; };
  }, [file, turns]);

  useEffect(() => {
    const measure = () => { const r = frame.current?.getBoundingClientRect(); if (r) setBox({ w: r.width, h: r.height }); };
    measure();
    window.addEventListener("resize", measure);
    return () => window.removeEventListener("resize", measure);
  }, []);

  const base = src && box.w ? Math.max(box.w / src.w, box.h / src.h) : 1; // photo just covers the frame at zoom 1
  const dw = src ? src.w * base * zoom : 0, dh = src ? src.h * base * zoom : 0;
  const clamp = useCallback((p) => ({ x: Math.min(0, Math.max(box.w - dw, p.x)), y: Math.min(0, Math.max(box.h - dh, p.y)) }), [box.w, box.h, dw, dh]);

  // Centre the photo when it loads or the frame size changes.
  useEffect(() => { if (src && box.w) setPos({ x: (box.w - src.w * base) / 2, y: (box.h - src.h * base) / 2 }); }, [src, box.w, box.h]); // eslint-disable-line react-hooks/exhaustive-deps

  // Zoom around the frame centre, keeping the same spot in the middle.
  const zoomTo = (z) => {
    const nz = Math.min(4, Math.max(1, z));
    const cx = box.w / 2, cy = box.h / 2;
    const rx = (cx - pos.x) / dw, ry = (cy - pos.y) / dh;
    const ndw = src.w * base * nz, ndh = src.h * base * nz;
    setZoom(nz);
    setPos({ x: Math.min(0, Math.max(box.w - ndw, cx - rx * ndw)), y: Math.min(0, Math.max(box.h - ndh, cy - ry * ndh)) });
  };

  const down = (e) => {
    e.currentTarget.setPointerCapture?.(e.pointerId);
    const pts = (pinch.current ||= new Map());
    pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pts.size === 1) drag.current = { sx: e.clientX, sy: e.clientY, px: pos.x, py: pos.y };
    if (pts.size === 2) { const [a, b] = [...pts.values()]; drag.current = { dist: Math.hypot(a.x - b.x, a.y - b.y), z: zoom }; }
  };
  const move = (e) => {
    const pts = pinch.current;
    if (!pts?.has(e.pointerId) || !drag.current) return;
    pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pts.size >= 2 && drag.current.dist) { const [a, b] = [...pts.values()]; zoomTo(drag.current.z * (Math.hypot(a.x - b.x, a.y - b.y) / drag.current.dist)); return; }
    if (drag.current.sx !== undefined) setPos(clamp({ x: drag.current.px + e.clientX - drag.current.sx, y: drag.current.py + e.clientY - drag.current.sy }));
  };
  const up = (e) => { pinch.current?.delete(e.pointerId); if (!pinch.current?.size) drag.current = null; else { const [p] = [...pinch.current.values()]; drag.current = { sx: p.x, sy: p.y, px: pos.x, py: pos.y }; } };
  // Mouse wheel zoom on a computer (added by hand so the page doesn't scroll at the same time).
  const zoomRef = useRef(null);
  zoomRef.current = (e) => { if (!src) return; e.preventDefault(); zoomTo(zoom * (e.deltaY < 0 ? 1.1 : 0.9)); };
  useEffect(() => {
    const el = frame.current;
    if (!el) return;
    const h = (e) => zoomRef.current?.(e);
    el.addEventListener("wheel", h, { passive: false });
    return () => el.removeEventListener("wheel", h);
  }, []);
  const nudge = (dx, dy) => setPos((p) => clamp({ x: p.x + dx, y: p.y + dy }));

  const save = async () => {
    if (!src || !box.w) return;
    const outH = Math.round(outWidth / aspect);
    const k = outWidth / box.w;
    const c = document.createElement("canvas");
    c.width = outWidth; c.height = outH;
    const ctx = c.getContext("2d");
    ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, outWidth, outH);
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(src.canvas, pos.x * k, pos.y * k, dw * k, dh * k);
    const blob = await new Promise((r) => c.toBlob(r, "image/jpeg", 0.82));
    if (!blob) return setErr("Could not prepare the photo. Please try another one.");
    onDone(blob);
  };

  return createPortal(
    <div className="cropper-backdrop" role="dialog" aria-modal="true" aria-label={title || tr("Adjust photo")}>
      <div className="cropper card">
        <strong>{title || tr("Adjust photo")}</strong>
        <p className="ad-muted" style={{ margin: 0, fontSize: 14 }}>{tr("Drag to move. Use the slider or two fingers to zoom. Only what's inside the frame is saved.")}</p>
        <div ref={frame} className="cropper-frame" style={{ aspectRatio: `${aspect}` }}
          onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}
          tabIndex={0} onKeyDown={(e) => { const s = 10; if (e.key === "ArrowLeft") nudge(s, 0); if (e.key === "ArrowRight") nudge(-s, 0); if (e.key === "ArrowUp") nudge(0, s); if (e.key === "ArrowDown") nudge(0, -s); }}>
          {src ? <img src={src.url} alt="" draggable={false} style={{ width: dw, height: dh, transform: `translate(${pos.x}px, ${pos.y}px)` }} /> : <span className="ad-muted">{err || tr("Loading…")}</span>}
          <span className="cropper-grid" aria-hidden="true" />
        </div>
        <div className="cropper-tools">
          <button type="button" className="btn-soft" onClick={() => zoomTo(zoom - 0.25)} disabled={!src || zoom <= 1} aria-label={tr("Zoom out")}>−</button>
          <input type="range" min={1} max={4} step={0.01} value={zoom} onChange={(e) => zoomTo(Number(e.target.value))} disabled={!src} aria-label={tr("Zoom")} />
          <button type="button" className="btn-soft" onClick={() => zoomTo(zoom + 0.25)} disabled={!src || zoom >= 4} aria-label={tr("Zoom in")}>+</button>
          <button type="button" className="btn-soft" onClick={() => setTurns((t) => (t + 1) % 4)} disabled={!src} aria-label={tr("Turn photo")}>↻</button>
        </div>
        {err && src && <p className="err" role="alert" style={{ margin: 0 }}>{err}</p>}
        <div className="row" style={{ gap: 8, justifyContent: "flex-end" }}>
          <button type="button" className="btn-soft" onClick={onCancel} disabled={busy}>{tr("Cancel")}</button>
          <button type="button" className="btn-red" onClick={save} disabled={!src || busy}>{busy ? tr("Saving…") : tr("Use this photo")}</button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
