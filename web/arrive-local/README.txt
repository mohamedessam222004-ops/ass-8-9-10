ARRIVE – website (connected to the ARRIVE backend)

HOW TO RUN (3 terminals)
1. Backend API (in the backend folder):      npm run start:dev        -> http://localhost:3000
2. AI route service (in the backend folder): npm run ai:start         -> http://localhost:8000
3. This website (in this folder):            python -m http.server 5500     (or: npx serve -l 5500)
   then open http://localhost:5500/index.html
Do not double-click the html files: open them through http://localhost.

BACKEND ADDRESS
The site calls http://localhost:3000 by default. To use another address, open the browser console once and run:
  localStorage.setItem('arrive_api', 'https://your-api.example.com')
In production also set CORS_ORIGINS in the backend .env to this website's address.

PAGES
index.html, services.html       public pages. The Metro / Monorail / Trains / Bus popups load the real stations from the backend
signup.html, signin.html        accounts on the backend (JWT access token + refresh token, refreshed automatically)
reset.html                      choose a new password with the reset code (development: the code is printed in the backend console)
dashboard.html                  name, wallet balance, upcoming trips, saved places, quick route
checkout.html                   plan a trip (AI ranking or standard planner) -> choose a route -> pay -> one QR for the whole trip
                                ?from=Helwan&to=Attaba&mode=metro  searches right away;  ?pay=<bookingId> pays a held booking
tickets.html                    my journeys with their QR codes, bookings waiting for payment, cancel, rate a finished trip
wallet.html                     balance, top up, saved cards / mobile wallets, recent activity
station.html                    gate check for staff (admin accounts only): entry / exit, station check, camera scanning
station-qr.html                 printable station poster: the QR opens the planner from that station

THE ASSISTANT (chat-widget.js / chat-widget.css)
The "اسأل المساعد" button on every page. Type for example "عاوز اروح العتبة":
it asks where you are (or use 📍), shows route cards, books with one tap, pays from the wallet or a saved card,
and shows the QR inside the chat. It also answers "رصيدي كام", "حجوزاتي", "تذكرتي", "الغي الحجز".
Any element with data-open-chat opens it (data-chat-text="..." sends a message right away).

PAYMENTS (sandbox – no real money)
Card numbers never leave the browser: gateway.js turns them into a token and only the token is sent.
Approved 4242 4242 4242 4242 · declined 4000 0000 0000 0002 · no funds 4000 0000 0000 9995 · any future date, any 3 digits.
Mobile wallet: any 01xxxxxxxxx (01000000000 is declined).
Going live: replace tokenize() in gateway.js with your gateway's JS SDK (Paymob / Fawry / Stripe) and switch the backend gateway.

MANDATORY PROFILE (onboarding.html)
After the first sign in every passenger must enter: full name, date of birth (age), national ID (14 digits, checked
against the birth date) and one payment method. Until then every private page sends them to onboarding.html and the
backend refuses bookings and payments. The national ID is stored encrypted; only the last 4 digits are ever shown.

REWARD POINTS
Every ticket = 10 points. Every 100 points = EGP 10 added to the wallet automatically. Shown on the wallet page and dashboard.

ADMINS
An admin who signs in here is sent straight to the admin panel (separate site: ..\arrive-admin, http://localhost:5600).

LANGUAGE AND THEME
The "ع / EN" and "🌙 / ☀️" buttons in the header switch Arabic / English and dark / light. Both are remembered.
Arabic turns the whole site right-to-left; texts are translated in i18n.js (add new English texts to its dictionary).

SIGN IN WITH GOOGLE
The button appears automatically when the backend has WEB_CLIENT_ID (GET /auth/config).
One-time setup in Google Cloud Console > APIs & Services > Credentials > your OAuth client (Web application):
add every address the site is opened from to "Authorized JavaScript origins", for example
  http://localhost:5500   and your public https address later.
Without it Google shows "The given origin is not allowed for the given client ID" and the button does nothing.

FILES
i18n.js           language (English / Arabic, RTL) + theme (light / dark) + the header buttons. Loaded first on every page
theme.css         dark mode colors and Arabic layout fixes
auth.js           API client (tokens, automatic refresh) + sign in / sign up / Google / reset + page guards
gateway.js        sandbox card tokenizer
tickets-core.js   QR drawing + formatting helpers (tickets are created and signed by the backend)
service-modal.js  the four "select your route" popups
app.css           styles for the pages above
The original local-storage version is kept in ..\arrive-local-backup-original
