// Ready follow-up messages staff can send to a customer about their order (English is what the server saves;
// the customer's token page shows it in their language).
export const SHOP_MSGS = [
  { key: "ready", en: "✅ Your order is ready. Please come and collect it.", te: "✅ మీ ఆర్డర్ రెడీ. వచ్చి తీసుకోండి.", hi: "✅ आपका ऑर्डर तैयार है। आकर ले जाएँ।" },
  { key: "waiting", en: "📍 We're waiting for you at the counter.", te: "📍 కౌంటర్ దగ్గర మీ కోసం ఎదురుచూస్తున్నాం.", hi: "📍 काउंटर पर आपका इंतज़ार कर रहे हैं।" },
  { key: "minutes", en: "⏳ 5 more minutes, please.", te: "⏳ ఇంకో 5 నిమిషాలు, దయచేసి.", hi: "⏳ बस 5 मिनट और।" },
  { key: "making", en: "🍳 We've started making your order.", te: "🍳 మీ ఆర్డర్ తయారు చేయడం మొదలుపెట్టాం.", hi: "🍳 आपका ऑर्डर बनना शुरू हो गया।" },
  { key: "counter", en: "🙏 Please talk to the counter about your order.", te: "🙏 మీ ఆర్డర్ గురించి కౌంటర్‌తో మాట్లాడండి.", hi: "🙏 अपने ऑर्डर के बारे में काउंटर से बात करें।" },
];
export const msgText = (m, lang) => {
  const p = SHOP_MSGS.find((x) => x.key === m.key);
  return p ? p[lang] || p.en : m.text;
};
