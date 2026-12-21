// Staff sign in with their mobile number and a password. Behind the scenes their login is an email made from
// the number (nobody ever emails it). Works on both server and phone.
export const STAFF_DOMAIN = "staff.paytoken.app";
export const cleanPhone = (v) => String(v || "").replace(/\D/g, "").replace(/^(91|0)(?=[6-9]\d{9}$)/, "");
export const isPhone = (v) => /^[6-9]\d{9}$/.test(cleanPhone(v));
export const phoneEmail = (v) => `${cleanPhone(v)}@${STAFF_DOMAIN}`;
// What the person typed in "Email or mobile number" → the login email.
export const loginEmail = (v) => (isPhone(v) && !String(v).includes("@") ? phoneEmail(v) : String(v || "").trim().toLowerCase());
export const isStaffEmail = (e) => String(e || "").toLowerCase().endsWith(`@${STAFF_DOMAIN}`);
export const phoneOf = (e) => (isStaffEmail(e) ? String(e).split("@")[0] : "");
