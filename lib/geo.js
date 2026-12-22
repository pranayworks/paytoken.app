// GPS guard maths. Works on the server and the phone.
const R = 6371000;
const rad = (d) => (d * Math.PI) / 180;
// Distance in metres between two points (haversine).
export function distanceM(a, b) {
  const dLat = rad(b.lat - a.lat), dLng = rad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}
export const validPoint = (p) => p && Number.isFinite(p.lat) && Number.isFinite(p.lng) && Math.abs(p.lat) <= 90 && Math.abs(p.lng) <= 180 && !(p.lat === 0 && p.lng === 0);

// "17.4401, 78.3489" or a Google Maps link (…/@17.44,78.34,17z, ?q=17.44,78.34, !3d17.44!4d78.34, ll=) → { lat, lng } or null.
export function parsePoint(text) {
  const s = decodeURIComponent(String(text || "")).trim();
  const tries = [
    /!3d(-?\d+(?:\.\d+)?)!4d(-?\d+(?:\.\d+)?)/,
    /@(-?\d+(?:\.\d+)?),\s*(-?\d+(?:\.\d+)?)/,
    /[?&](?:q|query|ll|destination|center)=(-?\d+(?:\.\d+)?),\s*(-?\d+(?:\.\d+)?)/,
    /^(-?\d{1,2}(?:\.\d+)?)\s*[, ]\s*(-?\d{1,3}(?:\.\d+)?)$/,
  ];
  for (const re of tries) {
    const m = re.exec(s);
    if (m) { const p = { lat: Number(m[1]), lng: Number(m[2]) }; if (validPoint(p)) return p; }
  }
  return null;
}

export const RADIUS_CHOICES = [50, 100, 150, 200, 300];
export const MAX_ACCURACY_M = 300; // a reading rougher than this can't tell inside from outside
// Is the phone at the shop? GPS on phones can be off by 10–50 m (more indoors), so the phone's own
// accuracy (up to 150 m) is added to the shop's radius before saying "too far".
export function atShop(shop, phone) {
  if (!validPoint(phone)) return { ok: false, why: "noLocation" };
  const acc = Number(phone.acc) || 0;
  if (acc > MAX_ACCURACY_M) return { ok: false, why: "rough" };
  const d = distanceM({ lat: shop.geo_lat, lng: shop.geo_lng }, phone);
  const allowed = Number(shop.geo_radius_m || 100) + Math.min(acc, 150);
  return { ok: d <= allowed, why: d <= allowed ? "" : "far", distance: Math.round(d) };
}
// The GPS guard is switched off (removed by the team): customers are never asked for their location.
export const guardOn = () => false;
export const mapLink = (p) => `https://www.google.com/maps?q=${p.lat},${p.lng}`;
