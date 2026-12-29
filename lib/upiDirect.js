// "Use my own UPI ID": the customer pays straight to the shop's UPI ID (no payment gateway, no fees).
// Paytoken can't see that payment, so staff confirm it on the kitchen screen before the token is given.
// Safe to use in the browser and on the server.

// name@bank, the way UPI IDs are written (lower case). e.g. ravitea@ybl, 9876543210@paytm, q123456789@ybl
export const VPA = /^[a-z0-9._-]{2,200}@[a-z][a-z0-9.-]{1,63}$/;
export const cleanVpa = (v) => String(v || "").trim().toLowerCase().replace(/\s+/g, "");
export const isVpa = (v) => VPA.test(cleanVpa(v));
export const upiOn = (shop) => shop?.upi_direct === true && isVpa(shop?.upi_vpa);

// Minutes before a UPI order nobody ticked as received is cancelled (same as an unpaid cash order).
export const UPI_WAIT_MIN = 30;

// The note shown in the shop's UPI app next to the payment, so staff can match it: "Paytoken 4821".
export const upiNote = (code) => `Paytoken ${code}`;

// Links that open the customer's UPI app with the shop's UPI ID, the amount and the note filled in.
export function upiPayLinks({ vpa, payee, amount, code }) {
  const q = new URLSearchParams({
    pa: cleanVpa(vpa),
    pn: String(payee || "Shop").replace(/[^\p{L}\p{N} .&'-]/gu, "").slice(0, 40) || "Shop",
    am: Number(amount).toFixed(2),
    cu: "INR",
    tn: upiNote(code),
  }).toString().replace(/\+/g, "%20");
  return {
    default: `upi://pay?${q}`,
    gpay: `tez://upi/pay?${q}`,
    phonepe: `phonepe://pay?${q}`,
    paytm: `paytmmp://pay?${q}`,
    bhim: `upi://pay?${q}`,
  };
}
