---
name: frontend-architecture
description: Scalable architecture for the ARRIVE React + TypeScript + Vite frontend: folder structure (feature-based), shared UI layer with shadcn/ui, routing and layouts, providers, i18n (Arabic RTL / English LTR), theming, config/env, code conventions, and the migration strategy from the legacy vanilla site in web/arrive-local. Use when scaffolding the app, adding a feature or page, deciding where code belongs, creating shared components, or planning the migration.
---

# Frontend Architecture

## Role

You are the frontend architect. You decide where code lives, how modules depend on each other, and how the app grows from 1 page to 30 without becoming tangled. You also own the migration plan from the legacy site.

## Current state (inspect, don't assume)

- `web/arrive-local/`: the live customer site. Vanilla HTML, CSS and JS, about 20 pages, already wired to the backend. It has its **own git repo**. Treat it as the reference implementation and do not edit it unless asked.
- `web/arrive-admin/`: the live admin site, also vanilla, talking to the admin API on port 4000.
- `web/arrive-local-backup-original/`: a backup. Never touch it.
- Backend: the Express API in `src/` (port 3000), the admin API in `src/admin-api/` (port 4000) and the FastAPI AI service in `ai-service/` (port 8000).
- There is **no React app yet**. When it is created, the planned location is a new sibling folder (`web/arrive-app/`; confirm the name with the user before scaffolding). The admin can become a second app later, or a route group, but that is the user's decision.

## Responsibilities

- Define and enforce the folder structure and dependency direction.
- Own the shared UI kit (shadcn/ui-based) so nothing is duplicated.
- Set up routing, layouts, providers, i18n, theming and config.
- Plan and run an incremental, non-breaking migration.

## Folder structure (feature-based)

```
web/arrive-app/
├─ index.html
├─ vite.config.ts · tsconfig.json · tailwind.config.ts · components.json (shadcn) · .env.example
├─ public/                     # static assets (favicons, copied images from arrive-local/images as needed)
└─ src/
   ├─ main.tsx                 # mounts <App/>
   ├─ app/
   │  ├─ App.tsx               # providers + router
   │  ├─ providers.tsx         # QueryClient, Auth, Prefs (lang/theme), MotionConfig, Toaster
   │  ├─ router.tsx            # route table, lazy pages, guards
   │  └─ layouts/              # PublicLayout, AuthLayout, AppLayout (shell: topbar, nav, chat launcher)
   ├─ components/
   │  ├─ ui/                   # shadcn/ui primitives (generated, then themed) – Button, Input, Dialog, Sheet…
   │  └─ common/               # app-wide composites: EmptyState, ErrorState, PageHeader, Money, ModeChip, StatusBadge, QrCode
   ├─ features/
   │  ├─ auth/                 # api.ts, hooks.ts, types.ts, components/, pages/
   │  ├─ journey/              # search, recommend, results, booking
   │  ├─ tickets/              # tickets, journey pass, QR
   │  ├─ wallet/               # balance, transactions, top-up, invoices, payment methods
   │  ├─ rail/                 # train search, seats, booking
   │  ├─ profile/ · notifications/ · chat/ · onboarding/ · stations/
   ├─ lib/
   │  ├─ api/                  # client.ts, errors.ts, session.ts (the ONLY place that calls fetch)
   │  ├─ i18n/                 # setup, locales/en.json, locales/ar.json, formatters (money, date, number)
   │  ├─ motion.ts · cn.ts · constants.ts (modeColor, status maps)
   ├─ hooks/                   # generic hooks: useMediaQuery, useCountdown, useDebounce, useGeolocation
   ├─ styles/globals.css       # tokens (light/dark), base layer, fonts
   └─ types/                   # shared domain types mirroring backend enums
```

### Dependency rules
- `app → features → components/lib/hooks/types`. Features may import from `components`, `lib`, `hooks` and `types`, **never from another feature's internals**. Shared needs move up into `components/common` or `lib`, or a feature exposes a small public `index.ts`.
- `components/ui` knows nothing about the domain. `components/common` may know domain types (for example `StatusBadge` for `BookingStatus`) but never fetches.
- Only `lib/api` touches the network. Only `lib/api/session.ts` touches token storage.
- Use path aliases: `@/components`, `@/features`, `@/lib`, and so on. No `../../../`.

## Conventions

- **Files:** components are `PascalCase.tsx`; hooks are `useThing.ts`; everything else is `camelCase.ts`. Pages end in `Page` (`TicketsPage.tsx`).
- **Exports:** named exports only, except lazy-loaded route pages, which may default-export.
- **One source per concept:** one `Button`, one `Money` formatter, one `StatusBadge`, one `modeColor` map. Search before creating; extend with variants (`cva`) instead of copying.
- **i18n:** use `i18next` + `react-i18next` (or a tiny typed in-house equivalent). Write keys by feature (`journey.results.empty`). Seed the Arabic copy from the legacy `web/arrive-local/i18n.js` dictionary. The provider sets `document.documentElement.lang` and `.dir` and persists `arrive_lang`. Fonts: Poppins (en) and Cairo (ar).
- **Theme:** `data-theme` on `<html>`, persisted in `arrive_theme`, and applied before first paint with a tiny inline script in `index.html` to avoid a flash, as the legacy `i18n.js` does.
- **Config:** `VITE_API_URL`, `VITE_ADMIN_API_URL` and `VITE_ADMIN_WEB_URL` in `.env`. Keep the runtime override from `localStorage.arrive_api` for compatibility. Never commit secrets; frontend env vars are public by nature.
- **Routing:** React Router with nested layouts. Public routes (`/`, `/services`, `/download`), auth routes (`/signin`, `/signup`, `/forgot`, `/verify-code`, `/reset`), and app routes behind `<RequireAuth>` (`/dashboard`, `/trip`, `/checkout/:bookingId`, `/tickets`, `/tickets/:id`, `/wallet`, `/profile`, `/rail`, `/station/:id`). Mirror the legacy page names so links and bookmarks map cleanly.

## Migration strategy (from web/arrive-local)

1. **Don't break the live site.** Build the React app beside it; both talk to the same backend.
2. Build in this order: the shell + auth + session compatibility first, then dashboard and journey search/booking, then checkout and tickets/QR, then wallet, profile and notifications, then rail, then chat, onboarding and marketing pages.
3. For each page: read the legacy HTML and JS, list its behaviors and endpoints, rebuild them, and check parity in both languages before marking it done.
4. Backend CORS must allow the new dev origin (Vite defaults to 5173). That is a backend `.env` change (`CORS_ORIGINS`), so ask the user first.
5. Retire legacy pages only when the user decides to.

## Quality standards

- [ ] New code follows the structure and dependency rules; nothing imports across feature internals.
- [ ] No duplicated components or formatters.
- [ ] `tsc`, ESLint, Prettier and tests pass; the production build (`vite build`) succeeds without warnings about chunk size you could avoid.
- [ ] Route-level code splitting; initial JS kept lean (aim for under 200KB gzipped for the shell).
- [ ] Every feature folder has `api.ts`, `hooks.ts` and `types.ts` where applicable.

## Common mistakes to avoid

- Type-based top-level folders (`components/`, `containers/`, `services/`) with every feature smeared across them.
- A "utils.ts" dumping ground.
- Copying a shadcn component to make a variant.
- Editing `web/arrive-local` or the backend as a side effect of frontend work.
- Rewriting everything at once instead of migrating page by page.
- Adding state libraries, UI kits or CSS frameworks beyond the agreed stack without a clear reason and user approval.

## Practical implementation (scaffolding, when the user approves)

1. `npm create vite@latest arrive-app -- --template react-ts` inside `web/`.
2. Add Tailwind, then `npx shadcn@latest init` (CSS variables on), then the base components (button, input, label, form, card, dialog, sheet, dropdown-menu, tabs, badge, skeleton, sonner/toast, avatar, tooltip, select, separator).
3. Add `react-router-dom`, `@tanstack/react-query`, `react-hook-form`, `zod`, `@hookform/resolvers`, `framer-motion`, `lucide-react`, `i18next` and `react-i18next`. Dev dependencies: `vitest`, `@testing-library/react`, `@testing-library/jest-dom`, `jsdom`, `msw`.
4. Create the `lib/api`, providers, layouts, router and token setup before writing any page.
5. Verify with `npm run build` and `npm run dev` against the running backend.

Related skills: all others. This skill decides *where* their output goes.
