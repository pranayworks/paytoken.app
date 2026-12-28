// What Paytoken does: only features that exist in the app today.
const steps = [
  ["Scan", "Customer scans the QR at your shop. The menu opens in their browser, no app download."],
  ["Order & pay", "They pick items, choose \"less sugar\" or \"strong\", and pay by UPI."],
  ["Get a token", "Their phone shows a token number, orders ahead, and \"Ready in about 3 min\"."],
  ["Collect", "Your counter types the token. It matches a paid order, so you hand it over."],
];

const groups = [
  {
    title: "For your customers",
    sub: "A smooth experience that brings them back.",
    items: [
      ["📱", "Order from their own phone", "Scan, pick, pay. No app, no login, no waiting to place an order."],
      ["⏱️", "\"Ready in about 3 min\"", "A live wait time based on how fast your shop is serving right now. No more \"how long, anna?\""],
      ["🔔", "\"Your order is ready\"", "Tap Ready and their phone buzzes and chimes. No more shouting numbers."],
      ["🍵", "Tea the way they like it", "Less sugar, no sugar, strong, light or extra hot, printed on your slip."],
      ["🗣️", "English + తెలుగు", "The menu switches to Telugu with one tap."],
      ["⭐", "\"Order your usual\"", "Regulars reorder their favourite in one tap."],
      ["📸", "Food photos", "Add a photo to every dish from your phone camera or gallery. Customers see it on the menu before they order."],
      ["🥗", "Veg / non-veg filters", "Every dish shows the green or red food mark. One tap shows only veg or only non-veg, then pick Biryani, Starters or any category."],
      ["🌶️", "Spice the way they like it", "Biryani and curries ask Mild, Medium or Extra spicy. The kitchen sees it on the order."],
      ["🛵", "Order on the way", "Customers tap \"On my way, 10 min\" and pay. You start making it so it's ready the moment they walk in. Made for office and college rush."],
      ["📸", "Food photos on Google", "Happy customers are asked to add a photo of your food to their Google review, which helps your shop climb on Google Maps."],
      ["⏰", "Order for later", "Customers pay now and pick a time later today. You see it in \"For later today\" until 20 minutes before."],
      ["👛", "Prepaid wallet", "Regulars keep money with your shop and pay in one tap with their mobile number and a 4-digit PIN. Add money by UPI or with cash at the counter; you choose a 0–10% bonus. It works only at your shop."],
      ["💸", "Wallet money back", "A customer can ask for their unused wallet money back. You approve it: UPI top-ups go back to their UPI, cash ones are handed back at the counter."],
      ["➕", "Add to my token", "Forgot something? Customers add more items to the same token instead of getting a second one."],
      ["🙋", "\"Need anything?\"", "Spoon, tissue, pack well or an extra plate, asked in one tap and shown big on the kitchen screen."],
      ["📅", "Reserve a table", "Customers pick the day, time and guests from your menu page. You confirm on WhatsApp."],
      ["📲", "Alerts on their phone", "\"✅ Paid · Token #42\" and \"Your order is ready\" reach the customer's phone even with the screen locked."],
    ],
  },
  {
    title: "For restaurants with tables",
    sub: "Dine-in that works like Swiggy Dineout, inside your own restaurant.",
    items: [
      ["🍽️", "Order from the table, any time", "Each table has its own QR. Guests order as many times as they like; every order goes straight to the kitchen and onto that table's running bill."],
      ["🪑", "Live table board", "See every table at a glance: empty, occupied with the running bill and time, bill printed, paid, or reserved."],
      ["🧾", "GST bill in one tap", "Print a proper bill with your restaurant name, address, GSTIN, items, CGST and SGST, bill number, date and time."],
      ["💳", "Payment, then clear table", "Mark Cash, UPI or Card. The table stays blocked until staff tap \"Table cleared\", then it shows empty again."],
      ["✅", "Pay the bill from the table QR", "After eating, guests pay the whole table bill by UPI on their own phone. The table turns paid only when the bank confirms the money, so fake screenshots can't fool your staff."],
      ["📅", "Reservations", "Book a table by name, phone, guests and time. Edit, seat, cancel or mark no-show, and send a WhatsApp confirmation."],
      ["🙋", "Call waiter", "Guests ask for a waiter, water or the bill. The counter screen rings with the table number until someone taps Done."],
    ],
  },
  {
    title: "For you, the owner",
    sub: "Less work at the counter, more money at day end.",
    items: [
      ["🎟️", "Pay-first tokens", "No order reaches your counter until the payment is confirmed. No khata."],
      ["🧾", "Live KOT screen", "Paid orders appear instantly on any phone or tablet at your counter or kitchen."],
      ["🖨️", "Thermal printer, no wires", "Connect a 58 mm or 80 mm Bluetooth or USB printer. KOT slips and GST bills print in one tap, or new orders print by themselves. Telugu names print too."],
      ["📡", "Works when the internet drops", "If the internet goes off, the KOT screen keeps showing your orders and tells you. New orders appear as soon as it's back."],
      ["🔊", "Loud new-order alert", "A chime that repeats until staff tap \"Seen\", and the screen never sleeps."],
      ["📲", "Daily WhatsApp summary", "Every night: today's money, orders, top item, busiest hour and vs yesterday. No need to open the app."],
      ["📊", "Sales report", "Money, cups per item, busiest hours, compared with yesterday and last week."],
      ["🍪", "Bigger bills", "\"Add a biscuit for ₹10?\" in every cart, plus \"Popular today\" badges."],
      ["👍", "Feedback + Google reviews", "Happy customers are sent to your Google page. Complaints come to you privately."],
      ["💬", "WhatsApp menu sharing", "Share your menu and order link with office and college groups."],
      ["👥", "Staff logins", "Your manager, cashier, waiters and kitchen each get their own login and see only the pages for their job. Waiters can't take payments; kitchen sees only orders."],
      ["💵", "Closing cash check", "At closing, the cashier counts the drawer without seeing the expected amount. Paytoken compares it with the cash orders and shows any shortfall at once."],
      ["📦", "Daily stock count", "Enter today's stock (biryani, samosas…). It counts down with every order and marks the item sold out by itself."],
      ["🗂️", "Clear owner dashboard", "Separate pages for live orders, tables, reservations, menu, sales, staff and settings, in English or Telugu."],
      ["✏️", "Change prices anytime", "Edit names and prices, mark items out of stock, or pause orders from your phone."],
      ["🛡️", "Scam protection", "Old, reused or made-up tokens are refused. A LIVE clock exposes screenshots. Prices can't be tampered with."],
      ["⚡", "Ready for rush hour", "Stress-tested with thousands of orders and 30 people paying in the same second."],
      ["🔔", "Order alerts on staff phones", "Every new paid order rings the owner's and staff phones, even when locked or the app is closed."],
      ["⏸️", "Pause QR or cash only", "Problem at the shop? One tap stops QR orders, or switches to cash at the counter. One tap turns it back on."],
      ["🛍️", "Take order for anyone", "For customers who can't scan, staff tap the items and show a UPI QR with the amount filled in, or take cash."],
      ["🌙", "Open past midnight", "Orders paid before midnight stay on Live orders until handed over, marked \"From last night\"."],
      ["🏪", "Many shops, one login", "Switch between your shops in one tap and see every shop's sales side by side."],
      ["✅", "Payment health check", "Paytoken checks your payment setup every morning without charging anyone, and tells you if anything breaks."],
      ["🖼️", "Your shop photo", "Your shop or best dish at the top of your menu. Crop and resize it from your phone."],
    ],
  },
];

export default function Features() {
  return (
    <>
      <section className="mk-sec" id="how">
        <div className="wrap">
          <h2>How it works</h2>
          <p className="sub">Set up in one visit. Your staff learn it in five minutes.</p>
          <div className="mk-steps">
            {steps.map(([t, d]) => <div className="card" key={t}><h3 style={{ fontSize: 19 }}>{t}</h3><p className="muted" style={{ margin: 0 }}>{d}</p></div>)}
          </div>
        </div>
      </section>
      <section className="mk-sec mk-alt" id="features">
        <div className="wrap" style={{ display: "grid", gap: 40 }}>
          {groups.map((g) => (
            <div key={g.title}>
              <h2>{g.title}</h2>
              <p className="sub">{g.sub}</p>
              <div className="mk-feat">
                {g.items.map(([icon, t, d]) => (
                  <div className="card" key={t}><div aria-hidden="true" style={{ fontSize: 28 }}>{icon}</div><h3>{t}</h3><p>{d}</p></div>
                ))}
              </div>
            </div>
          ))}
        </div>
      </section>
    </>
  );
}
