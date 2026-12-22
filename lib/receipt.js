// What goes on a printed slip, as simple lines. Shared by the thermal printer (ESC/POS) code and tests.
// A line is one of: { text, align, bold, big }, { left, right, bold }, { rule: true }, { feed: n }.

const money = (n) => Number(n || 0).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const whole = (n) => "Rs." + Number(n || 0).toLocaleString("en-IN");
const time = (t) => (t ? new Date(t).toLocaleTimeString("en-IN", { timeZone: "Asia/Kolkata", hour: "2-digit", minute: "2-digit" }) : "");
const when = (t) => new Date(t).toLocaleString("en-IN", { timeZone: "Asia/Kolkata", day: "2-digit", month: "short", year: "numeric", hour: "numeric", minute: "2-digit" });
const slot = (t) => new Date(t).toLocaleTimeString("en-IN", { timeZone: "Asia/Kolkata", hour: "numeric", minute: "2-digit" });

// Kitchen slip (KOT) for one paid order.
export function kotLines(order, shopName) {
  const L = [
    { text: shopName, align: "center", bold: true },
    { text: `KOT  ${time(order.paid_at)}`, align: "center" },
    { text: `TOKEN ${order.token}`, align: "center", bold: true, big: true },
  ];
  if (order.table_no) L.push({ text: `TABLE ${order.table_no}`, align: "center", bold: true, big: true });
  if (order.pickup_at) {
    const onWay = order.paid_at && new Date(order.pickup_at) - new Date(order.paid_at) <= 31 * 60000;
    L.push({ text: `${onWay ? "ON THE WAY - ARRIVING" : "READY BY"} ${slot(order.pickup_at).toUpperCase()}`, align: "center", bold: true });
  }
  L.push({ rule: true });
  for (const i of (order.items || []).filter((x) => x.qty > 0)) {
    L.push({ left: `${i.qty} x ${i.name}`, right: whole(i.qty * i.price), bold: true });
    if (i.who) L.push({ text: `  > for ${i.who}`, bold: true });
    if (i.notes?.length) L.push({ text: `  * ${i.notes.join(", ")}`, bold: true });
  }
  L.push({ rule: true });
  if (order.payment_mode === "table") L.push({ left: "ON TABLE BILL", right: whole(order.amount), bold: true });
  else if (order.payment_mode === "cash" && !order.cash_received_at) {
    L.push({ left: "CASH - COLLECT", right: whole(order.amount), bold: true });
    L.push({ text: "** COLLECT CASH FIRST **", align: "center", bold: true });
  } else {
    L.push({ left: order.payment_mode === "cash" ? "PAID (CASH)" : "PAID", right: whole(order.amount), bold: true });
    if (order.payment_mode !== "cash" && order.payment_ref) L.push({ text: String(order.payment_ref), align: "center" });
  }
  L.push({ feed: 3 });
  return L;
}

// Customer bill for a table (from table_bill / table_bill_data).
export function billLines(bill) {
  const gst = Number(bill.gst_percent) || 0;
  const L = [{ text: bill.shop?.name || "", align: "center", bold: true, big: true }];
  if (bill.shop?.address) L.push({ text: bill.shop.address, align: "center" });
  if (bill.shop?.phone) L.push({ text: `Phone: ${bill.shop.phone}`, align: "center" });
  if (bill.shop?.gstin) L.push({ text: `GSTIN: ${bill.shop.gstin}`, align: "center" });
  L.push({ text: gst > 0 ? "TAX INVOICE" : "BILL", align: "center", bold: true }, { rule: true });
  L.push({ left: `Bill No: ${bill.bill_no || "-"}`, right: `Table: ${bill.table}` });
  L.push({ text: `Date: ${when(bill.billed_at || new Date().toISOString())}` });
  if (bill.guest_name) L.push({ text: `Guest: ${bill.guest_name}${bill.guests ? ` (${bill.guests})` : ""}` });
  L.push({ rule: true });
  for (const i of bill.items || []) {
    L.push({ text: i.name });
    L.push({ left: `  ${i.qty} x ${money(i.price)}`, right: money(i.amount) });
  }
  L.push({ rule: true }, { left: "Item total", right: money(bill.item_total) });
  if (gst > 0) {
    L.push({ left: bill.prices_include_gst ? "Taxable (incl. GST)" : "Taxable value", right: money(bill.taxable) });
    L.push({ left: `CGST @ ${gst / 2}%`, right: money(bill.cgst) }, { left: `SGST @ ${gst / 2}%`, right: money(bill.sgst) });
  }
  if (Number(bill.round_off)) L.push({ left: "Round off", right: money(bill.round_off) });
  L.push({ rule: true }, { left: "TOTAL", right: `Rs.${money(bill.total)}`, bold: true, big: true }, { rule: true });
  if (bill.pay_method) L.push({ left: "Paid by", right: String(bill.pay_method).toUpperCase() });
  L.push({ text: bill.shop?.footer || "Thank you! Visit again.", align: "center" }, { text: "Billing by Paytoken", align: "center" }, { feed: 3 });
  return L;
}

export function testLines(width) {
  return [
    { text: "Paytoken", align: "center", bold: true, big: true },
    { text: "Printer connected", align: "center" },
    { rule: true },
    { left: "Paper", right: `${width} mm` },
    { left: "1 x Masala chai", right: "Rs.15" },
    { rule: true },
    { text: "If you can read this, it works.", align: "center" },
    { feed: 3 },
  ];
}
