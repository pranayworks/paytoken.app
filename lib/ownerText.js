// Words on the shop owner's and staff screens, in English and Telugu.
export const OWNER_TEXT = {
  en: {
    nav: { overview: "Overview", kot: "Live orders", tables: "Tables", reservations: "Reservations", menu: "Menu", report: "Sales report", qr: "QR & posters", staff: "Staff", settings: "Settings", attendance: "My attendance" },
    sub: {
      attendance: "Mark entry and exit, and see your days",
      overview: "Today at a glance", kot: "Orders reach this screen the moment they're placed", tables: "Who's sitting where, running bills, print bill, take payment",
      reservations: "Table bookings by name, phone and time", menu: "Items, prices, veg / non-veg, spice and stock", report: "Sales, best sellers and busy hours",
      qr: "Your shop's QR code and counter poster", staff: "Logins for your manager, cashier, waiters and kitchen", settings: "Hours, bill and GST details, plan",
    },
    roles: { owner: "Owner", manager: "Manager", cashier: "Cashier", waiter: "Waiter", kitchen: "Kitchen" },
    signOut: "Sign out", myShops: "All my shops", customerMenu: "Customer menu", nowServing: "Now serving TV", language: "Language", locked: "Upgrade",
    notForRole: "This page isn't available for your role.",
    table: (n) => `Table ${n}`, empty: "Empty", occupied: "Occupied", billed: "Bill printed", paid: "Paid · clear table", reserved: "Reserved",
    seat: "Seat guests", printBill: "Print bill", reprint: "Print bill again", payCash: "Cash", payUpi: "UPI", payCard: "Card", takePay: "Payment received",
    clear: "Table cleared", freeTable: "Free this table", guests: "Guests", name: "Name", since: (m) => `${m} min`, orders: (n) => `${n} order${n === 1 ? "" : "s"}`,
    served: "Served", cooking: "In kitchen", noOrders: "No orders yet", total: "Total", runningBill: "Running bill",
    addBooking: "New reservation", phone: "Phone", time: "Time", date: "Date", note: "Note", anyTable: "Any table", save: "Save", cancel: "Cancel",
    seatBooking: "Seat now", noShow: "No-show", cancelBooking: "Cancel booking", edit: "Edit", noBookings: "No reservations for this day.",
    upcoming: "Upcoming", todayStats: "Today", revenue: "Sales", ordersToday: "Orders", openTables: "Tables in use", pending: "Waiting in kitchen",
  },
  te: {
    nav: { overview: "సారాంశం", kot: "లైవ్ ఆర్డర్లు", tables: "టేబుల్స్", reservations: "రిజర్వేషన్లు", menu: "మెనూ", report: "అమ్మకాల రిపోర్ట్", qr: "QR & పోస్టర్లు", staff: "సిబ్బంది", settings: "సెట్టింగ్స్", attendance: "నా హాజరు" },
    sub: {
      attendance: "ఎంట్రీ, ఎగ్జిట్ నమోదు చేసి మీ రోజులు చూడండి",
      overview: "ఈరోజు ఒక్క చూపులో", kot: "ఆర్డర్ చేసిన వెంటనే ఇక్కడ కనిపిస్తుంది", tables: "ఎవరు ఎక్కడ కూర్చున్నారు, బిల్, చెల్లింపు",
      reservations: "పేరు, ఫోన్, సమయంతో టేబుల్ బుకింగ్", menu: "ఐటమ్‌లు, ధరలు, వెజ్ / నాన్-వెజ్, కారం, స్టాక్", report: "అమ్మకాలు, ఎక్కువ అమ్ముడైనవి, రద్దీ సమయం",
      qr: "మీ షాప్ QR, కౌంటర్ పోస్టర్", staff: "మేనేజర్, క్యాషియర్, వెయిటర్, కిచెన్ లాగిన్లు", settings: "సమయాలు, బిల్ & GST వివరాలు, ప్లాన్",
    },
    roles: { owner: "యజమాని", manager: "మేనేజర్", cashier: "క్యాషియర్", waiter: "వెయిటర్", kitchen: "కిచెన్" },
    signOut: "సైన్ అవుట్", myShops: "నా షాప్‌లు", customerMenu: "కస్టమర్ మెనూ", nowServing: "నౌ సర్వింగ్ టీవీ", language: "భాష", locked: "అప్‌గ్రేడ్",
    notForRole: "మీ పాత్రకు ఈ పేజీ అందుబాటులో లేదు.",
    table: (n) => `టేబుల్ ${n}`, empty: "ఖాళీ", occupied: "కూర్చున్నారు", billed: "బిల్ ప్రింట్ అయింది", paid: "చెల్లించారు · క్లియర్ చేయండి", reserved: "రిజర్వ్",
    seat: "కూర్చోబెట్టండి", printBill: "బిల్ ప్రింట్", reprint: "మళ్లీ బిల్ ప్రింట్", payCash: "క్యాష్", payUpi: "UPI", payCard: "కార్డ్", takePay: "చెల్లింపు అందింది",
    clear: "టేబుల్ క్లియర్", freeTable: "టేబుల్ ఖాళీ చేయండి", guests: "అతిథులు", name: "పేరు", since: (m) => `${m} నిమి`, orders: (n) => `${n} ఆర్డర్లు`,
    served: "ఇచ్చాం", cooking: "కిచెన్‌లో", noOrders: "ఇంకా ఆర్డర్లు లేవు", total: "మొత్తం", runningBill: "ప్రస్తుత బిల్",
    addBooking: "కొత్త రిజర్వేషన్", phone: "ఫోన్", time: "సమయం", date: "తేదీ", note: "గమనిక", anyTable: "ఏ టేబుల్ అయినా", save: "సేవ్", cancel: "రద్దు",
    seatBooking: "ఇప్పుడు కూర్చోబెట్టండి", noShow: "రాలేదు", cancelBooking: "బుకింగ్ రద్దు", edit: "మార్చు", noBookings: "ఈ రోజు రిజర్వేషన్లు లేవు.",
    upcoming: "రాబోయేవి", todayStats: "ఈరోజు", revenue: "అమ్మకాలు", ordersToday: "ఆర్డర్లు", openTables: "వాడుకలో టేబుల్స్", pending: "కిచెన్‌లో వేచి ఉన్నవి",
  },
  hi: {
    nav: { overview: "सारांश", kot: "लाइव ऑर्डर", tables: "टेबल", reservations: "रिज़र्वेशन", menu: "मेनू", report: "बिक्री रिपोर्ट", qr: "QR और पोस्टर", staff: "स्टाफ़", settings: "सेटिंग्स", attendance: "मेरी हाज़िरी" },
    sub: {
      attendance: "एंट्री और एग्ज़िट लगाएँ, अपने दिन देखें",
      overview: "आज एक नज़र में", kot: "ऑर्डर होते ही यहाँ दिखते हैं", tables: "कौन कहाँ बैठा है, चालू बिल, बिल प्रिंट, भुगतान",
      reservations: "नाम, फ़ोन और समय से टेबल बुकिंग", menu: "आइटम, कीमत, वेज / नॉन-वेज, तीखापन और स्टॉक", report: "बिक्री, सबसे ज़्यादा बिकने वाले और भीड़ का समय",
      qr: "आपकी दुकान का QR और काउंटर पोस्टर", staff: "मैनेजर, कैशियर, वेटर और किचन के लॉगिन", settings: "समय, बिल और GST विवरण, प्लान",
    },
    roles: { owner: "मालिक", manager: "मैनेजर", cashier: "कैशियर", waiter: "वेटर", kitchen: "किचन" },
    signOut: "साइन आउट", myShops: "मेरी सभी दुकानें", customerMenu: "ग्राहक मेनू", nowServing: "नाउ सर्विंग टीवी", language: "भाषा", locked: "अपग्रेड",
    notForRole: "यह पेज आपकी भूमिका के लिए उपलब्ध नहीं है।",
    table: (n) => `टेबल ${n}`, empty: "खाली", occupied: "भरी", billed: "बिल प्रिंट हुआ", paid: "भुगतान हुआ · टेबल खाली करें", reserved: "आरक्षित",
    seat: "बैठाएँ", printBill: "बिल प्रिंट करें", reprint: "बिल फिर से प्रिंट करें", payCash: "कैश", payUpi: "UPI", payCard: "कार्ड", takePay: "भुगतान मिला",
    clear: "टेबल खाली", freeTable: "यह टेबल खाली करें", guests: "मेहमान", name: "नाम", since: (m) => `${m} मिनट`, orders: (n) => `${n} ऑर्डर`,
    served: "परोसा", cooking: "किचन में", noOrders: "अभी कोई ऑर्डर नहीं", total: "कुल", runningBill: "चालू बिल",
    addBooking: "नया रिज़र्वेशन", phone: "फ़ोन", time: "समय", date: "तारीख", note: "नोट", anyTable: "कोई भी टेबल", save: "सेव करें", cancel: "रद्द करें",
    seatBooking: "अभी बैठाएँ", noShow: "नहीं आए", cancelBooking: "बुकिंग रद्द करें", edit: "बदलें", noBookings: "इस दिन कोई रिज़र्वेशन नहीं।",
    upcoming: "आने वाले", todayStats: "आज", revenue: "बिक्री", ordersToday: "ऑर्डर", openTables: "इस्तेमाल में टेबल", pending: "किचन में इंतज़ार",
  },
};

// Which pages each role sees.
export const PAGES = [
  // key, path, roles, feature (owner sees locked pages with an Upgrade tag)
  ["overview", "", ["owner", "manager"]],
  ["kot", "/kot", ["owner", "manager", "cashier", "waiter", "kitchen"]],
  ["tables", "/tables", ["owner", "manager", "cashier", "waiter"], "tables"],
  ["reservations", "/reservations", ["owner", "manager", "cashier", "waiter"], "tables"],
  ["menu", "/menu", ["owner", "manager"]],
  ["report", "/report", ["owner", "manager"]],
  ["qr", "/qr", ["owner", "manager"]],
  ["staff", "/staff", ["owner"], "staff"],
  ["attendance", "/attendance", ["manager", "cashier", "waiter", "kitchen"]],
  ["settings", "/settings", ["owner"]],
];
export const canSee = (role, key) => !!PAGES.find((p) => p[0] === key)?.[2].includes(role);
