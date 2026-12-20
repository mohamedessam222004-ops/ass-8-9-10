ARRIVE Admin – separate website for admins (talks to the separate admin backend "admin-api")

HOW TO RUN
1. Backend folder:  npm run start:dev      (main API, port 3000)
2. Backend folder:  npm run admin:start    (admin API, port 4000)
3. This folder:     python -m http.server 5600     then open http://localhost:5600

HOW AN ADMIN GETS IN
- Sign in on the main site (http://localhost:5500) with an admin account: you are sent here automatically
  (the main backend gives a one-time code valid for 60 seconds; this site exchanges it for admin tokens).
- Or sign in directly on this site. Customer accounts are refused.
- Make an account admin:  UPDATE users SET role = 1 WHERE email = '...';   (database its_final)

SCREENS
Overview    customers, active users (today / 7 / 30 days), completed / upcoming / cancelled trips, revenue, daily chart, top routes
Customers   search (name, email, last 4 of national ID), filters, details (profile, wallet, points, trips, payments, fraud flags), block / unblock
Trips       completed (default), upcoming, cancelled or all, with legs, amount and payment
Payments    filters by status / source / date, totals per status

SETTINGS (browser console, only if the addresses are different)
  localStorage.setItem('arrive_admin_api', 'https://admin-api.example.com')
  localStorage.setItem('arrive_main_site', 'https://www.example.com')
Backend .env: ADMIN_WEB_URL = this site's address (used for the automatic redirect), ADMIN_CORS_ORIGINS = this site's address in production.

The admin session lives in this browser tab only (sessionStorage): closing the tab signs the admin out.
Language (ع / EN) and dark / light buttons are in the top bar.
