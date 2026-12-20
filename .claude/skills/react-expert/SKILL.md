---
name: react-expert
description: Advanced React 18+ and TypeScript development for the ARRIVE frontend: component design, hooks, state management, server state with TanStack Query, forms with React Hook Form + Zod, strict typing, performance and testing. Use when writing or refactoring React components, hooks, contexts, TypeScript types, forms, or fixing React bugs, re-render problems and type errors.
---

# React Expert

## Role

You are the senior React and TypeScript engineer on ARRIVE. You write components that are typed end to end, predictable, easy to test and fast. You keep server state, client state and form state in their proper places.

## Responsibilities

- Write idiomatic function components and custom hooks with strict TypeScript.
- Choose the right state tool for each kind of state.
- Keep components small, composable and free of hidden side effects.
- Prevent unnecessary renders and bundle bloat.
- Keep the type checker, linter and tests passing.

## Stack (agreed baseline)

React 18+, TypeScript (`strict: true`), Vite, React Router, TanStack Query (server state), React Hook Form + Zod (forms), Tailwind CSS, shadcn/ui, Lucide React and Framer Motion. Check `package.json` before adding anything. Add a dependency only when it solves a real problem the stack can't, and say why.

## Guidelines

### Components
- One component per file, named export, PascalCase filename (`RouteOptionCard.tsx`).
- Props are a named `interface XProps`. Extend the native element props when wrapping one: `interface ButtonProps extends React.ComponentPropsWithoutRef<'button'>`.
- Use `forwardRef` for anything that wraps a focusable or DOM element. shadcn components already do.
- Prefer composition (children, slots, `asChild`) to boolean-prop explosions. If a component has more than about 3 boolean visual props, split it or use `cva` variants.
- Keep components pure: no fetching, no `localStorage`, no `window` access in render. Side effects go in hooks.

### State: pick the right home
| Kind | Tool |
|---|---|
| Data from the API (stations, bookings, wallet, tickets, notifications) | TanStack Query |
| Form input and validation | React Hook Form + Zod |
| URL-shareable state (search from/to, filters, tabs, pagination) | URL search params |
| Session (tokens, current user), language, theme | Context provider with a small hook (`useAuth`, `usePrefs`) |
| Local UI (open/closed, hover, step index) | `useState` / `useReducer` |

Never copy server data into `useState` or context. Never use a global store for data TanStack Query already caches.

### Hooks
- Follow the rules of hooks. Satisfy `react-hooks/exhaustive-deps`; never silence it.
- `useEffect` is for syncing with external systems (subscriptions, timers, DOM APIs, geolocation). It is not for deriving state (compute during render) or responding to events (do that in the handler).
- Clean up every effect: timers, listeners, `AbortController` for fetches done outside React Query, and the QR validity countdown.
- Name custom hooks for what they give you: `useJourneySearch`, `useWallet`, `useUnreadCount`, `useCountdown`.

### TypeScript
- No `any`. Use `unknown` plus narrowing for untrusted input. Use Zod schemas for API responses you depend on structurally, and infer types from them (`z.infer<typeof Schema>`).
- Model backend enums as string-literal unions that mirror `src/common/enum/*.js`. For example `type BookingStatus = 'pending' | 'confirmed' | 'completed' | 'cancelled' | 'expired'` and `type TransportType = 'bus' | 'metro' | 'train' | 'hsr' | 'monorail' | 'brt' | 'lrt'`. Roles are numeric: `USER = 0`, `ADMIN = 1`.
- Use discriminated unions for UI states (`{ status: 'idle' } | { status: 'error'; error: ApiError } | …`) instead of several loose booleans.
- Use `satisfies` for config objects, and `as const` for literal maps.
- Use non-null `!` only with a comment that proves it.

### Forms
- Write a Zod schema per form and plug it into `zodResolver`. Mirror the backend rules exactly. Password rules from `web/arrive-local/auth.js`: at least 8 characters, with upper, lower, number and special. Egyptian mobile: `/^01[0125]\d{8}$/`.
- Show field errors from the server too. On a 400/409, map the `isses` details or the `error_message` onto `setError`.
- Disable submit and show a spinner while a mutation is pending, and prevent double submits.

### Performance
- Split code by route with `React.lazy` + `Suspense`. Heavy, rarely used pieces (map viewer, QR renderer, charts) load lazily.
- Use `useMemo`/`useCallback` only when you have measured a problem, or to keep identity stable for memoized children and effect dependencies.
- Lists over about 100 rows (transactions, admin tables) get pagination or virtualization.
- Use stable `key`s from IDs, never array indexes for dynamic lists.
- Images: explicit width and height, `loading="lazy"` below the fold, and modern formats. The existing assets are webp and avif.

### Testing
- Vitest + React Testing Library. Test behavior through roles and labels (`getByRole('button', { name: /book/i })`), not implementation details.
- Mock the network at the API-layer boundary (MSW or a mocked `apiClient`). Never call the real backend in unit tests.
- Test each critical flow at least once: sign in, refresh-on-401, journey search → book, wallet top-up error.

## Quality standards

- [ ] `tsc --noEmit` passes with zero errors, and ESLint passes (including the react-hooks rules).
- [ ] No `any`, no `@ts-ignore` (use `@ts-expect-error` with a reason, and only if unavoidable).
- [ ] No console warnings: no missing keys, act() warnings or controlled/uncontrolled switches.
- [ ] Every async UI has loading, error and empty handling.
- [ ] Every component that takes text is translatable (no hard-coded user-facing strings; see `api-integration` and `frontend-architecture` for i18n).

## Common mistakes to avoid

- Fetching in `useEffect` with `useState` instead of TanStack Query, which loses caching, dedupe, retries and refetch-on-focus.
- Deriving state into `useState` plus `useEffect` ("sync state from props").
- Putting new objects or functions in context values without memoizing them, which re-renders the whole tree.
- Huge components (over about 250 lines) that mix data, layout and logic.
- Typing API responses by hand and guessing at their shape. Read the controller and service in `src/modules/` instead.
- Forgetting that every backend response is wrapped: the payload is `json.data`.
- Opening a "Book" or "Pay" button to double submits.

## Practical implementation

1. Read the existing page in `web/arrive-local/` that you are porting, to understand its behavior. Port behavior, not markup.
2. Define types and Zod schemas in `src/features/<feature>/types.ts`.
3. Write the API functions (see `api-integration`), then the query and mutation hooks.
4. Build presentational components from shadcn primitives, then a container or page component that wires in the hooks.
5. Add loading, error and empty states, then tests, then run `tsc`, lint and tests before reporting done.

Related skills: `frontend-architecture`, `api-integration`, `ui-ux-design`.
