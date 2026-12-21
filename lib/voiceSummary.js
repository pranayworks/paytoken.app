// Today's sales as a short sentence in the owner's language (read aloud on the Overview page).
const hourText = (h, lang) => {
  const h12 = h % 12 || 12;
  if (lang === "te") return `${h12} ${h < 12 ? "ఉదయం" : h < 17 ? "మధ్యాహ్నం" : "సాయంత్రం"}`;
  if (lang === "hi") return `${h < 12 ? "सुबह" : h < 17 ? "दोपहर" : "शाम"} ${h12} बजे`;
  return `${h12} ${h < 12 ? "AM" : "PM"}`;
};

export function summaryText(lang, { shopName, revenue, orders, top, topQty, busyHour, yesterday }) {
  const diff = yesterday > 0 ? Math.round(((revenue - yesterday) / yesterday) * 100) : null;
  if (lang === "te") {
    return [
      `ఈరోజు ${shopName}లో మొత్తం అమ్మకాలు ${revenue} రూపాయలు, ${orders} ఆర్డర్లు.`,
      top ? `ఎక్కువగా అమ్ముడైనది ${top}, ${topQty}.` : "",
      busyHour != null ? `ఎక్కువ రద్దీ ${hourText(busyHour, "te")}కి.` : "",
      diff != null ? `నిన్నటి కంటే ${Math.abs(diff)} శాతం ${diff >= 0 ? "ఎక్కువ" : "తక్కువ"}.` : "",
    ].filter(Boolean).join(" ");
  }
  if (lang === "hi") {
    return [
      `आज ${shopName} में कुल बिक्री ${revenue} रुपये, ${orders} ऑर्डर।`,
      top ? `सबसे ज़्यादा बिका ${top}, ${topQty}।` : "",
      busyHour != null ? `सबसे ज़्यादा भीड़ ${hourText(busyHour, "hi")}।` : "",
      diff != null ? `कल से ${Math.abs(diff)} प्रतिशत ${diff >= 0 ? "ज़्यादा" : "कम"}।` : "",
    ].filter(Boolean).join(" ");
  }
  return [
    `Today at ${shopName}: ${revenue} rupees from ${orders} orders.`,
    top ? `Best seller: ${top}, ${topQty} sold.` : "",
    busyHour != null ? `Busiest hour: ${hourText(busyHour, "en")}.` : "",
    diff != null ? `${Math.abs(diff)} percent ${diff >= 0 ? "more" : "less"} than yesterday.` : "",
  ].filter(Boolean).join(" ");
}

