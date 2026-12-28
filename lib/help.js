// Topics for the Help button, in the 3 languages people use. Works on server and phone.
export const TOPICS = {
  payment: ["Payment problem", "పేమెంట్ సమస్య", "पेमेंट की समस्या"],
  order: ["Order / token problem", "ఆర్డర్ / టోకెన్ సమస్య", "ऑर्डर / टोकन की समस्या"],
  login: ["Can't sign in", "సైన్ ఇన్ కావడం లేదు", "साइन इन नहीं हो रहा"],
  printer: ["Printer", "ప్రింటర్", "प्रिंटर"],
  menu: ["Menu or prices", "మెనూ లేదా ధరలు", "मेनू या दाम"],
  qr: ["QR code", "QR కోడ్", "QR कोड"],
  plan: ["Plan or bill", "ప్లాన్ లేదా బిల్", "प्लान या बिल"],
  bug: ["Something not working (bug)", "ఏదో పని చేయడం లేదు (బగ్)", "कुछ काम नहीं कर रहा (बग)"],
  idea: ["Idea / request", "ఆలోచన / అభ్యర్థన", "सुझाव / माँग"],
  other: ["Something else", "ఇంకేదైనా", "कुछ और"],
};
export const CUSTOMER_TOPICS = ["payment", "order", "menu", "bug", "other"];
export const TEAM_TOPICS = ["payment", "order", "bug", "login", "printer", "menu", "qr", "plan", "idea", "other"];
export const topicLabel = (k) => (TOPICS[k] || TOPICS.other)[0];
