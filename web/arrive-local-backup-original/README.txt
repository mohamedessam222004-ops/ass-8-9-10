ARRIVE – local-storage version (no server, no database install)

HOW TO RUN
Open the folder with VS Code "Live Server", or run:  npx serve   (or: python3 -m http.server 8000)
then visit http://localhost:8000/signup.html
Do not double-click the html files: password hashing needs http://localhost or https.

FILES
signup.html, signin.html   the two pages   (auth.css styles, auth.js logic)
dashboard.html             only opens when signed in (auth.js sends visitors to signin.html)
index.html, services.html, style.css, script.js, dashboard.css/js, *-modal.css/.js, images/   rest of the site

HOW IT WORKS
- Accounts are saved in the browser's localStorage under "arrive_users".
- Passwords are salted and hashed with PBKDF2-SHA256 (210,000 rounds); the real password is never stored.
- "Remember me" keeps you signed in for 30 days; without it you are signed out when the browser closes.

IMPORTANT
Local storage lives in each visitor's own browser, can be read or edited by anyone using that
browser, and is not shared between devices. Use this for demos/prototypes only. For real accounts
use the Node.js + MySQL version (arrive-app).

==================== MONORAIL + METRO + TRAIN + BUS PAYMENT + QR TICKETS ====================
FLOW  Services/Dashboard > Monorail, Metro, Trains or Bus card > Find Route > "Buy ticket" > checkout.html (pay) > tickets.html (QR)
      Direct links: checkout.html?service=monorail | metro | train | bus   (optional &type=VIP &from=..&to=..)
      Passengers can also scan a station poster QR that opens checkout.html with the station pre-selected.

NEW FILES
checkout.html / checkout.js   trip + payment method (card or mobile wallet) + order summary
gateway.js                    SANDBOX payment gateway (no real money). Test card 4242 4242 4242 4242 = approved,
                              4000 0000 0000 0002 = declined, 4000 0000 0000 9995 = no funds
tickets.html / tickets.js     "My Tickets": QR code, status (Valid / Used / Expired), Save QR, Print
tickets-core.js               creates + signs tickets, draws QR codes, checks codes at the gate
station.html / station.js     GATE CHECK page: barcode scanner, camera or paste -> VALID / USED / EXPIRED / INVALID
station-qr.html / .js         makes the printable STATION QR poster (choose Monorail or Metro, station, your public website address)
services-data.js              stations + fares for ALL FOUR services - edit here if prices change
                              Monorail: 22 stations, EGP 20 / 40 / 55 / 80 (up to 5 / 10 / 15 / 22 stations)
                              Metro Line 1: 35 stations, EGP 10 / 12 / 15 / 20 (up to 9 / 16 / 23 / 39 stations)
                              Bus: BRT (14 stations, EGP 5 / 10 / 15 by stops) and Public Bus (flat EGP 10 ESTIMATE)
                              Train: 6 categories x 29 stations. First/Second Class A/C use the published ENR prices
                              for the main routes (Cairo to Aswan, Luxor, Qena, Sohag, Assiut, Minya, Alexandria,
                              Beni Suef + Alexandria-Aswan). EVERY OTHER train fare is an ESTIMATE from distance
                              (marked "~" at checkout). Replace with the official ENR price list before going live.
qrcode.js                     QR library (MIT licence, Kazuhiko Arase)
pay.css                       styles for these pages

GOING LIVE (required for real money and real gates)
1. Payments: replace charge() in gateway.js with a call to your server that creates an order with a real
   gateway (Paymob, Fawry Pay, Stripe...) and uses its hosted checkout. Never handle raw card numbers yourself.
2. Tickets: create and verify them on a server that keeps the signing key secret (the key in tickets-core.js
   is readable by anyone) and records "used" centrally so one ticket cannot be used at two gates.
3. Station QR: use your public https address, not localhost.
