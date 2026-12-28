// GST inside a price that already includes it (QR counter orders: the customer pays the menu price).
// amount: rupees paid (GST included); rate: GST % (e.g. 5 → 2.5% CGST + 2.5% SGST).
const r2 = (n) => Math.round(n * 100) / 100;
export function gstInside(amount, rate) {
  const a = Number(amount) || 0, g = Number(rate) || 0;
  if (a <= 0 || g <= 0) return { taxable: r2(a), cgst: 0, sgst: 0, tax: 0, rate: 0 };
  const taxable = r2((a * 100) / (100 + g));
  const tax = r2(a - taxable);
  const cgst = r2(tax / 2);
  return { taxable, cgst, sgst: r2(tax - cgst), tax, rate: g };
}
