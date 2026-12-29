// Owner verification rules, shared by the owner screen, the server and the team console.
export const KYC_BUCKET = "owner-kyc";
// Shops made on or after this day must verify before the owner portal opens.
export const KYC_START = "2026-12-30";
// Shops made before KYC_START get reminders, and are locked from this day if they still haven't verified.
export const KYC_DEADLINE = "2027-02-01";
export const ID_TYPES = { pan: "PAN card", aadhaar: "Aadhaar (masked)", voter: "Voter ID", dl: "Driving licence", passport: "Passport" };
export const KYC_PHOTOS = { selfie: "Owner photo", id: "ID card photo", shop: "Shop front photo" };
export const KYC_MAX = 1024 * 1024;

const day = (iso) => String(iso || "").slice(0, 10);
// needed: owner must fill the form; locked: the owner portal stays closed until they do.
export function kycState(row, shopCreatedAt, today) {
  const needed = !row || row.status === "rejected";
  const isNew = day(shopCreatedAt) >= KYC_START;
  return { needed, locked: needed && (isNew || today >= KYC_DEADLINE), status: row?.status || "none", deadline: isNew ? null : KYC_DEADLINE };
}

// Checks the typed details. Returns { ok, row } or { ok: false, error }.
export function checkKycFields(f) {
  const s = (k, max) => String(f?.[k] ?? "").replace(/[\u0000-\u001f\u007f<>]/g, " ").replace(/\s+/g, " ").trim().slice(0, max);
  const owner_name = s("owner_name", 80);
  const owner_phone = s("owner_phone", 20).replace(/\D/g, "").replace(/^(91|0)(?=[6-9]\d{9}$)/, "");
  const shop_address = s("shop_address", 300);
  const id_type = s("id_type", 20);
  const id_last4 = s("id_last4", 10).replace(/\s/g, "");
  const business_proof = s("business_proof", 40);
  if (owner_name.length < 2) return { ok: false, error: "Please type your full name as on your ID." };
  if (!/^[6-9]\d{9}$/.test(owner_phone)) return { ok: false, error: "Please type a 10-digit mobile number." };
  if (shop_address.length < 10) return { ok: false, error: "Please type the full shop address." };
  if (!ID_TYPES[id_type]) return { ok: false, error: "Please choose your ID type." };
  if (!/^[A-Za-z0-9]{4}$/.test(id_last4)) return { ok: false, error: "Type only the LAST 4 letters/digits of your ID number." };
  if (f?.confirm !== true && f?.confirm !== "true") return { ok: false, error: "Please tick the box to confirm the details are true." };
  return { ok: true, row: { owner_name, owner_phone, shop_address, id_type, id_last4: id_last4.toUpperCase(), business_proof } };
}
