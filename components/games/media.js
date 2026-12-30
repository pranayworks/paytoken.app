// Camera + sharing helpers for the token-page games. Camera pictures stay on the phone.
export async function openCamera(facing) {
  if (!navigator.mediaDevices?.getUserMedia) throw new Error("nocam");
  const stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: facing, width: { ideal: 640 }, height: { ideal: 480 } } });
  const video = document.createElement("video");
  video.playsInline = true; video.muted = true; video.autoplay = true;
  video.setAttribute("playsinline", "");
  video.srcObject = stream;
  await video.play().catch(() => {});
  await new Promise((r) => { if (video.readyState >= 2) r(); else video.onloadeddata = () => r(); setTimeout(r, 3000); });
  return { video, stop: () => stream.getTracks().forEach((t) => t.stop()) };
}

// Where a video frame lands when drawn "cover" (fills the screen, cropped). mirror for the front camera.
export function coverRect(vw, vh, W, H) {
  const s = Math.max(W / vw, H / vh);
  const w = vw * s, h = vh * s;
  return { x: (W - w) / 2, y: (H - h) / 2, w, h };
}

// Share a picture or video (WhatsApp, Instagram…) with the phone's share menu, or download it.
export async function shareFile(blob, name, text) {
  if (!blob) return false;
  const file = new File([blob], name, { type: blob.type });
  try {
    if (navigator.canShare?.({ files: [file] })) { await navigator.share({ files: [file], text }); return true; }
  } catch (e) { if (e?.name === "AbortError") return false; }
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob); a.download = name;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  return true;
}

export const vibrate = (p) => { try { navigator.vibrate?.(p); } catch {} };

// Tiny sound effects made on the phone (no files).
let ac = null;
export function beep(freq = 660, ms = 90, type = "sine", vol = 0.08) {
  try {
    ac = ac || new (window.AudioContext || window.webkitAudioContext)();
    const o = ac.createOscillator(), g = ac.createGain();
    o.type = type; o.frequency.value = freq; g.gain.value = vol;
    o.connect(g); g.connect(ac.destination);
    const t = ac.currentTime; o.start(t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + ms / 1000);
    o.stop(t + ms / 1000 + 0.02);
  } catch {}
}

// Loads the face tracker (MediaPipe Face Mesh, served from our own site) only when Samosa Gulp starts.
let fmPromise = null;
export function loadFaceMesh() {
  if (fmPromise) return fmPromise;
  fmPromise = new Promise((resolve, reject) => {
    const ready = () => {
      try {
        const fm = new window.FaceMesh({ locateFile: (f) => `/games/facemesh/${f}` });
        fm.setOptions({ maxNumFaces: 1, refineLandmarks: false, minDetectionConfidence: 0.5, minTrackingConfidence: 0.5 });
        resolve(fm);
      } catch (e) { reject(e); }
    };
    if (window.FaceMesh) return ready();
    const s = document.createElement("script");
    s.src = "/games/facemesh/face_mesh.js"; s.async = true; s.crossOrigin = "anonymous";
    s.onload = ready; s.onerror = () => reject(new Error("load"));
    document.head.appendChild(s);
  }).catch((e) => { fmPromise = null; throw e; });
  return fmPromise;
}
