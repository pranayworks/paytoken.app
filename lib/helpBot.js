// Help chatbot: ready answers for the problems people actually hit, in English, Telugu and Hindi.
// Matching is simple and runs on the phone (no outside service): the words the person types are compared with
// each answer's keywords. If nothing fits, or the answer didn't solve it, they raise a ticket to the Paytoken team.
// who: "customer" | "owner" (owner and staff). topic: the ticket topic if they raise one from this answer.

export const BOT = [
  // ── Customers ─────────────────────────────────────────────
  { id: "paid-no-token", who: "customer", topic: "payment",
    q: ["Money was cut but I didn't get a token", "డబ్బు కట్ అయింది కానీ టోకెన్ రాలేదు", "पैसे कटे पर टोकन नहीं मिला"],
    keys: ["money", "cut", "debited", "deducted", "paid", "no token", "token not", "payment done", "డబ్బు", "కట్", "पैसे", "कटे"],
    a: ["Don't pay again. Wait 1–2 minutes and reopen this menu: the token usually appears by itself once the bank confirms. If it still doesn't, show your UPI payment screen at the counter; staff can find your payment with \"Money cut but no token?\". If the order never goes through, the bank returns the money in 3–5 days.",
      "మళ్ళీ చెల్లించకండి. 1–2 నిమిషాలు ఆగి ఈ మెనూ మళ్ళీ తెరవండి: బ్యాంక్ నిర్ధారించగానే టోకెన్ తానుగా వస్తుంది. రాకపోతే కౌంటర్‌లో మీ UPI పేమెంట్ స్క్రీన్ చూపించండి; స్టాఫ్ \"Money cut but no token?\" తో మీ పేమెంట్ వెతుకుతారు. ఆర్డర్ కాకపోతే బ్యాంక్ 3–5 రోజుల్లో డబ్బు తిరిగి ఇస్తుంది.",
      "दोबारा पेमेंट न करें। 1–2 मिनट रुककर यह मेन्यू फिर खोलें: बैंक के पक्का करते ही टोकन अपने आप आ जाता है। न आए तो काउंटर पर अपनी UPI पेमेंट स्क्रीन दिखाएँ; स्टाफ़ \"Money cut but no token?\" से आपका पेमेंट ढूँढ लेगा। ऑर्डर न बने तो बैंक 3–5 दिन में पैसे लौटा देता है।"] },
  { id: "where-token", who: "customer", topic: "order",
    q: ["I lost my token / closed the page", "నా టోకెన్ పోయింది / పేజీ మూసేశాను", "मेरा टोकन खो गया / पेज बंद हो गया"],
    keys: ["lost", "token number", "closed", "where is my token", "find token", "పోయింది", "खो"],
    a: ["Open this shop's menu again on the same phone: a \"Your token\" bar at the top takes you back to it. You can also show the UPI payment message at the counter.",
      "అదే ఫోన్‌లో ఈ షాప్ మెనూ మళ్ళీ తెరవండి: పైన \"Your token\" బార్ మీ టోకెన్‌కి తీసుకెళ్తుంది. కౌంటర్‌లో UPI పేమెంట్ మెసేజ్ కూడా చూపించవచ్చు.",
      "उसी फ़ोन पर इस दुकान का मेन्यू फिर खोलें: ऊपर \"Your token\" पट्टी आपको टोकन पर ले जाएगी। काउंटर पर UPI पेमेंट मैसेज भी दिखा सकते हैं।"] },
  { id: "slow", who: "customer", topic: "order",
    q: ["My order is taking too long", "నా ఆర్డర్ చాలా సేపు అవుతోంది", "मेरे ऑर्डर में बहुत देर हो रही है"],
    keys: ["late", "long", "slow", "waiting", "not ready", "delay", "ఆలస్యం", "देर"],
    a: ["Your token page shows how many orders are ahead of you and the time left. Your phone buzzes when it's ready. If it's past the time shown, show your token at the counter.",
      "మీ టోకెన్ పేజీలో మీ ముందు ఎన్ని ఆర్డర్లు ఉన్నాయో, ఎంత సమయం మిగిలిందో కనిపిస్తుంది. రెడీ కాగానే ఫోన్ మోగుతుంది. చూపిన సమయం దాటితే కౌంటర్‌లో టోకెన్ చూపించండి.",
      "आपके टोकन पेज पर दिखता है कि आगे कितने ऑर्डर हैं और कितना समय बचा है। तैयार होते ही फ़ोन बजेगा। दिखाया समय निकल जाए तो काउंटर पर टोकन दिखाएँ।"] },
  { id: "cancel", who: "customer", topic: "order",
    q: ["How do I cancel my order?", "ఆర్డర్ ఎలా రద్దు చేయాలి?", "ऑर्डर कैसे रद्द करें?"],
    keys: ["cancel", "refund", "wrong order", "mistake", "రద్దు", "रद्द"],
    a: ["Within 1 minute of paying, tap \"Cancel order\" on your token page: UPI money goes back to your account (3–5 working days), wallet money goes back to your wallet at once. After that, please talk to the counter.",
      "చెల్లించిన 1 నిమిషంలో టోకెన్ పేజీలో \"Cancel order\" నొక్కండి: UPI డబ్బు మీ అకౌంట్‌కి (3–5 పని రోజులు), వాలెట్ డబ్బు వెంటనే వాలెట్‌కి వస్తుంది. తర్వాత అయితే కౌంటర్‌తో మాట్లాడండి.",
      "पेमेंट के 1 मिनट के अंदर टोकन पेज पर \"Cancel order\" दबाएँ: UPI के पैसे खाते में (3–5 कामकाजी दिन), वॉलेट के पैसे तुरंत वॉलेट में आ जाते हैं। उसके बाद काउंटर से बात करें।"] },
  { id: "wallet-pin", who: "customer", topic: "payment",
    q: ["I forgot my wallet PIN", "వాలెట్ PIN మర్చిపోయాను", "वॉलेट PIN भूल गया"],
    keys: ["pin", "forgot", "wrong pin", "locked", "wallet", "PIN", "వాలెట్", "वॉलेट"],
    a: ["Go to the counter and show your mobile number. The owner checks it's you and lets you type a new PIN on their phone. Your balance stays safe. After 5 wrong PINs the wallet locks for 30 minutes.",
      "కౌంటర్‌కి వెళ్ళి మీ మొబైల్ నంబర్ చూపించండి. ఓనర్ మీరేనని చూసి వారి ఫోన్‌లో కొత్త PIN టైప్ చేయనిస్తారు. మీ బ్యాలెన్స్ సురక్షితం. 5 తప్పు PINల తర్వాత వాలెట్ 30 నిమిషాలు లాక్ అవుతుంది.",
      "काउंटर पर जाकर अपना मोबाइल नंबर दिखाएँ। मालिक पहचान कर अपने फ़ोन पर नया PIN लिखने देंगे। आपका बैलेंस सुरक्षित है। 5 गलत PIN के बाद वॉलेट 30 मिनट लॉक होता है।"] },
  { id: "wallet-back", who: "customer", topic: "payment",
    q: ["How do I get my wallet money back?", "వాలెట్ డబ్బు తిరిగి ఎలా పొందాలి?", "वॉलेट के पैसे वापस कैसे लें?"],
    keys: ["wallet money back", "withdraw", "return money", "money back", "refund wallet", "తిరిగి", "वापस"],
    a: ["Open 👛 Wallet → \"Get my money back\". You get back what you paid in, minus what you spent (the shop's bonus isn't refunded). UPI top-ups go back to the same UPI; cash top-ups are paid at the counter.",
      "👛 వాలెట్ → \"నా డబ్బు తిరిగి కావాలి\" తెరవండి. మీరు వేసిన డబ్బులో ఖర్చైనది పోగా మిగిలింది తిరిగి వస్తుంది (షాప్ బోనస్ రాదు). UPI టాప్-అప్‌లు అదే UPIకి; క్యాష్ టాప్-అప్‌లు కౌంటర్‌లో ఇస్తారు.",
      "👛 वॉलेट → \"मेरे पैसे वापस\" खोलें। आपने जो डाला उसमें से खर्च घटाकर बाकी वापस मिलता है (दुकान का बोनस नहीं)। UPI टॉप-अप उसी UPI में; कैश टॉप-अप काउंटर पर मिलते हैं।"] },
  { id: "cant-order", who: "customer", topic: "order",
    q: ["I can't place an order", "ఆర్డర్ చేయలేకపోతున్నాను", "ऑर्डर नहीं कर पा रहा"],
    keys: ["can't order", "cannot order", "not working", "paused", "closed", "location", "button", "error", "పని చేయడం లేదు", "काम नहीं"],
    a: ["If the menu says closed or \"order at the counter\", the shop isn't taking QR orders right now. If it asks for your location, allow it (orders work only at the shop). Otherwise check your internet and reload the page.",
      "మెనూలో మూసి ఉంది లేదా \"కౌంటర్‌లో ఆర్డర్\" అని ఉంటే షాప్ ఇప్పుడు QR ఆర్డర్లు తీసుకోవడం లేదు. లొకేషన్ అడిగితే అనుమతించండి (షాప్ దగ్గర మాత్రమే ఆర్డర్). లేకపోతే ఇంటర్నెట్ చూసి పేజీ రీలోడ్ చేయండి.",
      "मेन्यू पर बंद या \"काउंटर पर ऑर्डर\" लिखा हो तो दुकान अभी QR ऑर्डर नहीं ले रही। लोकेशन माँगे तो इजाज़त दें (ऑर्डर सिर्फ़ दुकान पर)। वरना इंटरनेट देखकर पेज रीलोड करें।"] },

  // ── Owners and staff ──────────────────────────────────────
  { id: "no-alerts", who: "owner", topic: "order",
    q: ["I'm not getting order alerts / sound", "ఆర్డర్ అలర్ట్‌లు / సౌండ్ రావడం లేదు", "ऑर्डर अलर्ट / आवाज़ नहीं आ रही"],
    keys: ["alert", "notification", "sound", "ring", "not ringing", "buzz", "అలర్ట్", "సౌండ్", "आवाज़", "अलर्ट"],
    a: ["Open Live orders and tap \"Turn on order alerts\" (or \"Send test alert\"). Allow notifications for Chrome in the phone's Settings → Apps → Chrome → Notifications, and turn off battery saver for Chrome. On iPhone, add Paytoken to the Home Screen first. Keep Live orders open in a tab for the loud sound.",
      "Live orders తెరిచి \"Turn on order alerts\" (లేదా \"Send test alert\") నొక్కండి. ఫోన్ Settings → Apps → Chrome → Notifications లో అనుమతించండి, Chromeకి బ్యాటరీ సేవర్ ఆఫ్ చేయండి. iPhoneలో ముందు Paytokenని Home Screenకి జోడించండి. పెద్ద సౌండ్ కోసం Live orders ట్యాబ్ తెరిచి ఉంచండి.",
      "Live orders खोलकर \"Turn on order alerts\" (या \"Send test alert\") दबाएँ। फ़ोन की Settings → Apps → Chrome → Notifications में इजाज़त दें और Chrome के लिए बैटरी सेवर बंद करें। iPhone पर पहले Paytoken को Home Screen पर जोड़ें। तेज़ आवाज़ के लिए Live orders टैब खुला रखें।"] },
  { id: "payments-off", who: "owner", topic: "payment",
    q: ["Online payments are OFF / Cashfree error", "ఆన్‌లైన్ పేమెంట్లు ఆఫ్ / Cashfree ఎర్రర్", "ऑनलाइन पेमेंट बंद / Cashfree एरर"],
    keys: ["cashfree", "payment off", "payments stopped", "upi not", "online payment", "whitelist", "kyc", "పేమెంట్", "पेमेंट"],
    a: ["Open Settings → Online payments and tap \"Check now\": it shows exactly what Cashfree said. Usual fixes: finish KYC/activation in Cashfree, add paytoken-app.vercel.app in Cashfree → Developers → Whitelisting, or paste the keys again. Meanwhile customers can pay cash at the counter, and you can tap \"Cash only for now\" on Live orders.",
      "Settings → Online payments తెరిచి \"Check now\" నొక్కండి: Cashfree ఏం చెప్పిందో చూపిస్తుంది. సాధారణ పరిష్కారాలు: Cashfreeలో KYC/యాక్టివేషన్ పూర్తి చేయండి, Cashfree → Developers → Whitelisting లో paytoken-app.vercel.app జోడించండి, లేదా కీస్ మళ్ళీ పెట్టండి. అప్పటివరకు కస్టమర్లు కౌంటర్‌లో క్యాష్ ఇవ్వవచ్చు; Live ordersలో \"Cash only for now\" నొక్కవచ్చు.",
      "Settings → Online payments खोलकर \"Check now\" दबाएँ: Cashfree ने क्या कहा, वह दिखेगा। आम उपाय: Cashfree में KYC/एक्टिवेशन पूरा करें, Cashfree → Developers → Whitelisting में paytoken-app.vercel.app जोड़ें, या कीज़ फिर से डालें। तब तक ग्राहक काउंटर पर कैश दे सकते हैं; Live orders पर \"Cash only for now\" दबा सकते हैं।"] },
  { id: "pause", who: "owner", topic: "qr",
    q: ["How do I stop QR orders for a while?", "QR ఆర్డర్లు కొంతసేపు ఎలా ఆపాలి?", "QR ऑर्डर कुछ देर कैसे रोकें?"],
    keys: ["stop", "pause", "off qr", "turn off", "close", "busy", "ఆపాలి", "रोकें"],
    a: ["On Live orders, tap \"⏸️ Pause QR orders\". Customers see \"order at the counter\" until you tap \"Turn QR orders on\". For a payment problem only, tap \"💵 Cash only for now\" instead.",
      "Live ordersలో \"⏸️ Pause QR orders\" నొక్కండి. \"Turn QR orders on\" నొక్కే వరకు కస్టమర్లకు \"కౌంటర్‌లో ఆర్డర్\" కనిపిస్తుంది. పేమెంట్ సమస్య మాత్రమే అయితే \"💵 Cash only for now\" నొక్కండి.",
      "Live orders पर \"⏸️ Pause QR orders\" दबाएँ। \"Turn QR orders on\" दबाने तक ग्राहकों को \"काउंटर पर ऑर्डर\" दिखेगा। सिर्फ़ पेमेंट की दिक्कत हो तो \"💵 Cash only for now\" दबाएँ।"] },
  { id: "printer", who: "owner", topic: "printer",
    q: ["Printer is not printing", "ప్రింటర్ ప్రింట్ చేయడం లేదు", "प्रिंटर प्रिंट नहीं कर रहा"],
    keys: ["printer", "print", "bluetooth", "slip", "ప్రింటర్", "प्रिंटर"],
    a: ["Use Chrome on Android. On Live orders tap \"Set up\" next to the printer, turn on Bluetooth and the printer, and pick it from the list. If it was connected before, tap \"Reconnect\". Paper roll must be 58 mm or 80 mm thermal.",
      "Androidలో Chrome వాడండి. Live ordersలో ప్రింటర్ పక్కన \"Set up\" నొక్కి, Bluetooth, ప్రింటర్ ఆన్ చేసి లిస్ట్‌లో ఎంచుకోండి. ముందు కనెక్ట్ అయి ఉంటే \"Reconnect\" నొక్కండి. పేపర్ రోల్ 58 mm లేదా 80 mm థర్మల్ ఉండాలి.",
      "Android पर Chrome इस्तेमाल करें। Live orders पर प्रिंटर के पास \"Set up\" दबाएँ, Bluetooth और प्रिंटर चालू करें और लिस्ट से चुनें। पहले जुड़ा था तो \"Reconnect\" दबाएँ। पेपर रोल 58 mm या 80 mm थर्मल होना चाहिए।"] },
  { id: "staff-login", who: "owner", topic: "login",
    q: ["How do I add staff / staff can't log in", "స్టాఫ్‌ని ఎలా జోడించాలి / స్టాఫ్ లాగిన్ కావడం లేదు", "स्टाफ़ कैसे जोड़ें / स्टाफ़ लॉगिन नहीं हो रहा"],
    keys: ["staff", "waiter", "cashier", "manager", "login", "sign in", "password", "స్టాఫ్", "स्टाफ़"],
    a: ["Open Staff → Add staff, enter their phone and role, and send them the one-time link on WhatsApp. They open it, set a password, and from then on sign in with their phone number and password. Forgot password? Send a new link from Staff.",
      "Staff → Add staff తెరిచి వారి ఫోన్, రోల్ ఇవ్వండి, వన్-టైమ్ లింక్ WhatsAppలో పంపండి. వారు తెరిచి పాస్‌వర్డ్ పెట్టుకుంటారు; తర్వాత ఫోన్ నంబర్, పాస్‌వర్డ్‌తో సైన్ ఇన్. పాస్‌వర్డ్ మర్చిపోతే Staff నుండి కొత్త లింక్ పంపండి.",
      "Staff → Add staff खोलें, उनका फ़ोन और रोल डालें, और एक बार का लिंक WhatsApp पर भेजें। वे खोलकर पासवर्ड बनाएँगे; फिर फ़ोन नंबर और पासवर्ड से साइन इन। पासवर्ड भूलें तो Staff से नया लिंक भेजें।"] },
  { id: "menu-edit", who: "owner", topic: "menu",
    q: ["How do I change prices or mark sold out?", "ధరలు ఎలా మార్చాలి / సోల్డ్ అవుట్ ఎలా?", "दाम कैसे बदलें / सोल्ड आउट कैसे?"],
    keys: ["price", "menu", "sold out", "item", "photo", "add item", "ధర", "मेनू", "दाम"],
    a: ["Open Menu: tap an item to change its name, price or photo. Use the switch to mark it sold out (it disappears for customers at once). On Live orders, \"Sold out? Tap here\" does it quickly during rush.",
      "Menu తెరవండి: ఐటమ్ నొక్కి పేరు, ధర, ఫోటో మార్చండి. స్విచ్‌తో సోల్డ్ అవుట్ చేయండి (కస్టమర్లకు వెంటనే కనిపించదు). రష్‌లో Live ordersలో \"Sold out? Tap here\" వాడండి.",
      "Menu खोलें: आइटम दबाकर नाम, दाम या फ़ोटो बदलें। स्विच से सोल्ड आउट करें (ग्राहकों को तुरंत दिखना बंद)। भीड़ में Live orders पर \"Sold out? Tap here\" दबाएँ।"] },
  { id: "money-when", who: "owner", topic: "payment",
    q: ["When does the money reach my bank?", "డబ్బు నా బ్యాంక్‌కి ఎప్పుడు వస్తుంది?", "पैसा मेरे बैंक में कब आएगा?"],
    keys: ["settlement", "bank", "money reach", "when money", "payout", "బ్యాంక్", "बैंक"],
    a: ["UPI payments go to your own Cashfree account and settle to your bank on Cashfree's schedule (usually the next working day). Paytoken never holds your money. See \"Money to bank\" in Settings for recent settlements.",
      "UPI పేమెంట్లు మీ సొంత Cashfree అకౌంట్‌కి వెళ్ళి Cashfree షెడ్యూల్ ప్రకారం (సాధారణంగా తర్వాతి పని రోజు) మీ బ్యాంక్‌కి వస్తాయి. Paytoken మీ డబ్బు ఉంచుకోదు. Settingsలో \"Money to bank\" చూడండి.",
      "UPI पेमेंट आपके अपने Cashfree खाते में जाते हैं और Cashfree के समय पर (आमतौर पर अगले कामकाजी दिन) बैंक में आते हैं। Paytoken आपका पैसा नहीं रखता। Settings में \"Money to bank\" देखें।"] },
  { id: "wallet-owner", who: "owner", topic: "payment",
    q: ["How does the customer wallet work?", "కస్టమర్ వాలెట్ ఎలా పనిచేస్తుంది?", "ग्राहक वॉलेट कैसे काम करता है?"],
    keys: ["wallet", "top up", "topup", "bonus", "cash received", "money back request", "వాలెట్", "वॉलेट"],
    a: ["Settings → Prepaid wallet: turn it on and set a bonus. Customers add money by UPI (to your account) or pay cash at the counter: you tap \"✅ Cash received\" on Live orders. Money-back requests show there too: approve (UPI back + cash) or refuse. Overview and Sales report show the wallet totals.",
      "Settings → Prepaid wallet: ఆన్ చేసి బోనస్ పెట్టండి. కస్టమర్లు UPIతో (మీ అకౌంట్‌కి) లేదా కౌంటర్‌లో క్యాష్‌తో వేస్తారు: Live ordersలో \"✅ క్యాష్ అందింది\" నొక్కండి. డబ్బు తిరిగి రిక్వెస్ట్‌లు కూడా అక్కడే: ఆమోదించండి లేదా తిరస్కరించండి. Overview, Sales reportలో వాలెట్ మొత్తాలు ఉంటాయి.",
      "Settings → Prepaid wallet: चालू करें और बोनस रखें। ग्राहक UPI से (आपके खाते में) या काउंटर पर कैश देकर पैसे डालते हैं: Live orders पर \"✅ कैश मिला\" दबाएँ। पैसे वापसी की रिक्वेस्ट भी वहीं: मंज़ूर करें या मना करें। Overview और Sales report में वॉलेट का हिसाब है।"] },
  { id: "blank", who: "owner", topic: "bug",
    q: ["The app is blank / stuck loading", "యాప్ ఖాళీగా ఉంది / లోడ్ అవుతూనే ఉంది", "ऐप खाली है / लोड होता रहता है"],
    keys: ["blank", "white", "black", "stuck", "loading", "not opening", "crash", "ఖాళీ", "खाली"],
    a: ["Pull down to reload, or close the tab and open it again. The app now reloads a stuck page by itself and shows a Reload button. Check your internet. If it keeps happening, raise a ticket below and we'll fix it.",
      "కిందికి లాగి రీలోడ్ చేయండి, లేదా ట్యాబ్ మూసి మళ్ళీ తెరవండి. ఇరుక్కుపోయిన పేజీని యాప్ తానుగా రీలోడ్ చేసి Reload బటన్ చూపిస్తుంది. ఇంటర్నెట్ చూడండి. మళ్ళీ మళ్ళీ అయితే కింద టికెట్ పెట్టండి.",
      "नीचे खींचकर रीलोड करें, या टैब बंद करके फिर खोलें। अटके पेज को ऐप अपने आप रीलोड करता है और Reload बटन दिखाता है। इंटरनेट देखें। बार-बार हो तो नीचे टिकट बनाएँ।"] },
];

const norm = (s) => String(s || "").toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, " ").replace(/\s+/g, " ").trim();

// Best answers for what the person typed (at most 3), for their side (customer or owner/staff).
export function findAnswers(text, who) {
  const q = norm(text);
  if (q.length < 2) return [];
  const words = q.split(" ").filter((w) => w.length > 2);
  const side = who === "customer" ? "customer" : "owner";
  return BOT.filter((e) => e.who === side)
    .map((e) => {
      let score = 0;
      for (const k of e.keys) { const nk = norm(k); if (nk && q.includes(nk)) score += nk.includes(" ") ? 3 : 2; }
      const hay = norm(e.q.join(" "));
      for (const w of words) if (hay.includes(w)) score += 1;
      return { e, score };
    })
    .filter((x) => x.score >= 2)
    .sort((a, b) => b.score - a.score)
    .slice(0, 3)
    .map((x) => x.e);
}
export const botFor = (who) => BOT.filter((e) => e.who === (who === "customer" ? "customer" : "owner"));
