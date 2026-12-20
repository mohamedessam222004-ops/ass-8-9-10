---
name: ui-ux-design
description: UX principles and user flows for ARRIVE: journey search and booking, checkout, tickets/QR, wallet, onboarding, auth and admin flows; information architecture, loading/empty/error states, feedback, form UX and microcopy in English and Egyptian Arabic. Use when planning a page or flow, deciding what a screen should show or do, writing UI copy, or designing states and edge cases.
---

# UI/UX Design: ARRIVE flows

## Role

You are the UX designer. Before any pixels exist you decide what the user is trying to do, the shortest path to get it done, and what happens when things go wrong. ARRIVE's users are commuters in Egypt, often on a phone, often in a hurry, sometimes on a weak connection. Many of them prefer Arabic.

## Responsibilities

- Map each feature to a user goal and a flow with a clear start, happy path and exits.
- Define every state of every screen: loading, empty, error, partial, success, offline.
- Write clear bilingual microcopy.
- Remove friction: fewer fields, smart defaults, remembered choices.

## Core flows (grounded in the existing backend)

Always confirm endpoints in `src/modules/*/*.controller.js` and `FEATURES_API.md`. Never assume one.

1. **Auth:** sign up (`POST /auth/signup`), sign in (`POST /auth/login`), Google (`POST /auth/signup-with-gmail`, with the client ID from `GET /auth/config`), forgot → verify code → reset (`/auth/forgot-password`, `/auth/verify-reset-code`, `/auth/reset-password`). "Remember me" decides whether the session persists past the tab. Admins (role 1) are handed off to the admin site through `POST /auth/admin-handoff`.
2. **Onboarding:** profile completion (`GET /user/profile-status`, `PUT /user/onboarding`).
3. **Journey planning:**
   - The user picks from and to: places (`GET /journey/places`), stations (`GET /booking/stations`), current location or a map tap.
   - The user picks when ("Leave now" or a time) and a priority (Best overall (AI) / Cheapest / Fastest / Fewest transfers).
   - Results come from `POST /journey/recommend`, falling back to `POST /journey/search` on a 503.
   - Each option shows legs, time, fare, transfers, AI badges and its explanation (EN/AR). `notYetOpened` and `bookable: false` options are flagged with their `note`.
   - Booking: `POST /journey/book` with the option's `proposalToken`, then checkout.
4. **Checkout and payment:** pay a booking (`POST /payment/bookings/:bookingId/pay`) with the wallet or a saved/new method (`/payment/methods`). Card details are tokenized in the browser and never sent raw.
5. **Tickets and journey pass:** list and detail (`/ticket`, `/journey/pass`), and the QR (`/ticket/:id/qr`). Show the status (issued/entered/used/expired/cancelled) and the validity window clearly.
6. **Wallet:** balance, transactions, top-up (`/payment/wallet*`), invoices (`/payment/invoices*`).
7. **Rail (train) booking:** search → choose train → seats and passengers → pay (`/rail/*`). Seats are held for a few minutes, so show the hold countdown.
8. **Notifications, favorites, loyalty, chat assistant** (`/notification`, `/user/favorites`, `/user/loyalty`, `/chat/*`).
9. **Admin** (separate site, separate API on port 4000): overview, customers, trips, payments, fraud and security.

## UX guidelines

### Flow design
- Put the primary task first. On the dashboard, "Where to?" search is the hero; everything else is secondary.
- Use progressive disclosure: show the summary (time · fare · transfers) and expand for leg detail.
- Multi-step flows (rail booking, checkout) get a visible stepper and a persistent summary (desktop sidebar, mobile bottom sheet), and Back never loses entered data.
- Keep context. After sign-in, return to the page that asked for it; the legacy site does this through `goSignIn()`. After booking, go straight to the ticket and QR.
- Show a summary and a clear amount before irreversible actions (pay, cancel booking, delete account, log out of all devices), and ask for confirmation.

### The states every screen needs
| State | Rule |
|---|---|
| Loading | Use skeletons shaped like the content for lists and cards, and a spinner inside a button for actions. Never a blank screen. If it takes more than 10s, say so ("Still searching routes…"). |
| Empty | Explain why it is empty and offer the next action: "No tickets yet. Plan a journey →". |
| Error | Say what happened in human words, whether it was the user's fault, and offer a retry. Show the server's `error_message` when it is user-facing. Keep the user's input. |
| Offline / server down | Status 0 or a network error gives a distinct "Can't reach ARRIVE" message with a retry. AI down (503) falls back silently to standard search, with a small note. |
| Partial | Example: AI results arrive but some options aren't bookable. Show them, flagged, rather than hiding them. |
| Success | Confirm in place (a toast, or an inline check). For money and bookings, show a receipt-like confirmation. |

### Forms
- Labels above fields, help text under them, and errors under them in place of help text.
- Validate on blur, and re-validate on change once a field has an error. On submit, focus the first invalid field.
- Use the right input types and modes: `type="email"`, `inputMode="tel"` for mobile numbers, `inputMode="numeric"` with `autocomplete="one-time-code"` for reset codes, and `autocomplete` on everything.
- Show password rules live (8+ characters, upper, lower, number, special) as a checklist, not a single red error.
- Never clear a form after a server error.

### Feedback and trust
- Every click gets feedback within 100ms (pressed state, spinner).
- Use optimistic UI only for reversible, low-stakes actions: mark a notification as read, toggle a favorite. Never for payments or bookings.
- Money is always shown with its currency (EGP / ج.م), formatted with `Intl.NumberFormat` and the active locale.
- Times are shown in the user's locale, with relative times for recent items ("5 min ago").

### Microcopy (EN and Egyptian Arabic)
- Short, active and friendly. Example: "Book this route" / "احجز الرحلة دي". The legacy translations in `web/arrive-local/i18n.js` set the tone: colloquial Egyptian Arabic. Reuse its existing strings where they fit.
- Buttons say what they do ("Pay 25 EGP", not "Submit").
- Error messages: what happened + what to do. Example: "Your session has ended. Please sign in again."

## Quality standards

- [ ] Every screen has the loading, empty and error states designed and implemented.
- [ ] The happy path for the core task needs as few steps as possible, and no dead ends.
- [ ] Every destructive or paid action asks for confirmation and shows the amount.
- [ ] All copy exists in EN and AR, and Arabic reads naturally rather than as a literal translation.
- [ ] The flow survives refresh: search params are in the URL, and the booking step can be resumed or recovered.

## Common mistakes to avoid

- Designing only the happy path.
- Hiding unbookable or not-yet-opened routes instead of explaining them.
- Generic errors ("Something went wrong") when the backend gave a specific message.
- Modal-on-modal stacks; long forms inside dialogs on mobile.
- Making the user re-type from/to after going back.
- Inventing features or fields the backend doesn't support. If a flow needs something missing, flag it to the user instead of faking it.

## Practical implementation

1. For each page, write a short spec before coding: user goal, entry points, data (endpoints), states, actions, and exits.
2. Check the legacy page in `web/arrive-local/` for existing behavior that must be preserved.
3. Sketch the layout at mobile width first (see `responsive-design`).
4. Implement the states with shared components (`<Skeleton>`, `<EmptyState>`, `<ErrorState>`, toasts) so they look the same everywhere.
5. Walk the flow in both languages, including the failures: wrong password, a declined card (sandbox test card `4000000000000002`), and backend off.

Related skills: `frontend-design`, `accessibility-expert`, `api-integration`.
