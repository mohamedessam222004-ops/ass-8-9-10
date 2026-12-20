# ARRIVE (ITS): guide for Claude Code

ARRIVE is an intelligent transit system for Egypt: journey planning across metro, bus, train, HSR, monorail, BRT and LRT, with AI route recommendations, journey passes with QR codes, a wallet and payments, train seat booking, notifications, a chat assistant and an admin panel.

## Project map

| Path | What it is | Run |
|---|---|---|
| `src/` | Main Express 5 + Sequelize/PostgreSQL API (port 3000) | `npm run start:dev` |
| `src/admin-api/` | Separate admin API (port 4000) | `npm run admin:start` |
| `ai-service/` | FastAPI route-recommendation service (port 8000) | `npm run ai:start` |
| `web/arrive-local/` | Live customer website (vanilla HTML/CSS/JS, its own git repo) | static server on 5500 |
| `web/arrive-admin/` | Live admin website (vanilla) | static server on 5600 |
| `web/arrive-local-backup-original/` | Backup: never modify | |
| `FEATURES_API.md`, `JOURNEY_PASS.md`, `QR.md`, `README-SETUP.md` | API and setup docs (partly in Arabic) | |

Planned: a new React + TypeScript frontend, beside the legacy site (`web/arrive-app/`, name to be confirmed with the user).

## Ground rules

- Inspect before changing. Read the relevant controller and service in `src/modules/` and the legacy page in `web/arrive-local/` before building anything.
- Never invent backend endpoints, fields or enums. If the UI needs something missing, tell the user.
- Don't modify the backend, `web/arrive-local`, `web/arrive-admin` or the backup as a side effect of frontend work. Ask first.
- Preserve existing functionality. Migrate page by page; never rewrite wholesale.
- Frontend stack: React + TypeScript (strict), Vite, Tailwind CSS, shadcn/ui, Lucide React, Framer Motion, TanStack Query, React Hook Form + Zod, React Router, i18next. Add no other dependency without a reason and the user's approval.
- Every screen supports English (LTR) and Arabic (RTL), and light and dark themes.
- A task is done only when type checking, lint, tests and the build pass, and the page has been checked at mobile, tablet and desktop widths in both languages.

## Project skills (`.claude/skills/`)

Each skill is a `SKILL.md` that Claude loads automatically when a task matches its description. You can also invoke one directly with `/<skill-name>`.

| Skill | Use it for |
|---|---|
| `frontend-architecture` | Where code lives, folder structure, routing, providers, i18n/theme setup, migration plan |
| `react-expert` | Components, hooks, TypeScript, state (TanStack Query / RHF + Zod), performance, tests |
| `api-integration` | API client, JWT access/refresh rotation, protected routes, backend contracts, error mapping |
| `frontend-design` | Design tokens, color, typography, spacing, elevation, light/dark, visual consistency |
| `ui-ux-design` | User flows, screen specs, loading/empty/error states, forms, bilingual microcopy |
| `responsive-design` | Mobile-first layouts, adaptive navigation, tables, dialogs, maps, RTL-safe layout |
| `animation-expert` | Framer Motion and CSS transitions, micro-interactions, reduced motion |
| `accessibility-expert` | WCAG 2.2 AA, keyboard and focus, ARIA, screen readers in EN/AR, contrast |

### How they work together

1. **Plan a feature:** `ui-ux-design` (flow and states), then `api-integration` (verify the endpoints in the backend source), then `frontend-architecture` (where the files go).
2. **Build it:** `react-expert` (logic and types) together with `frontend-design` (visuals) and `responsive-design` (layout).
3. **Polish it:** `animation-expert` (purposeful motion only).
4. **Verify it:** `accessibility-expert` audit, plus the quality checklists in each skill.

When skills conflict, use this order of precedence: correctness against the backend (`api-integration`), then accessibility, then architecture rules, then visual and motion preferences.

## Key backend facts (details in `api-integration`)

- Success responses are `{ message, status, data }`; errors are `{ error_message, isses }`.
- Auth uses `Authorization: Bearer`. `POST /auth/refresh-token` takes the refresh token and rotates both tokens (single use), so refreshes must be single-flight.
- Roles: `0` user, `1` admin. Admins cannot sign in on the main site; they use the admin API and site.
- The session key `arrive_session` lives in `localStorage` (remember me) or `sessionStorage`. Preferences are `arrive_lang` and `arrive_theme`.
