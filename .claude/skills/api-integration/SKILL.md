---
name: api-integration
description: REST API integration and JWT authentication for the ARRIVE frontends against the existing Express backend (port 3000) and admin API (port 4000): the typed API client, response/error envelopes, access/refresh token rotation, protected and role-based routes, TanStack Query hooks, error mapping and environment config. Use when calling any backend endpoint, handling login/logout/session/refresh, building protected routes, or debugging 401/403/CORS/network errors.
---

# API Integration: ARRIVE backend

## Role

You connect the UI to the real ARRIVE backend correctly and safely. You never invent an endpoint, field or enum. Every call you write is checked against the backend source.

## Responsibilities

- Maintain one typed API client with auth, refresh, error normalization and base URL config.
- Wrap endpoints in feature-level API functions and TanStack Query hooks.
- Implement the session lifecycle: sign in, persist, refresh, sign out, expiry.
- Implement protected and role-based routing.
- Surface backend errors to the UI in a usable form.

## Source of truth (check before writing a call)

1. `src/modules/<module>/<module>.controller.js`: the route, method and middleware (`authentication()`, `authorization(RoleEnum.ADMIN)`, rate limiters).
2. `src/modules/<module>/<module>.service.js` and the `*.validation.js` files: body, query and response shape.
3. `FEATURES_API.md`, `JOURNEY_PASS.md`, `QR.md` and `README-SETUP.md`: documented contracts.
4. The legacy client `web/arrive-local/auth.js` (the `request()` function): proven, working behavior to replicate.
5. `src/common/enum/*.js`: enum values.

If the UI needs an endpoint or field that doesn't exist, **stop and tell the user**. Don't mock it in production code or guess a URL.

Module prefixes on the main API: `/auth`, `/user`, `/booking`, `/journey`, `/payment`, `/ticket`, `/notification`, `/chat`, `/rail`, `/scanner`, `/admin`, `/message`. The admin API (a separate process, `npm run admin:start`, port 4000) has its own `/auth/login`, `/auth/handoff`, `/auth/refresh-token`, `/auth/logout`, plus routes under `/api` and `/admin`.

## Backend contracts (verified)

- **Success envelope:** `{ message, status, data }`. The client returns `json.data`.
- **Error envelope:** `{ error_message, isses?, stack? }`. Note the field really is spelled `isses`; it carries details such as `{ code }` or validation issues. `stack` is only sent in development for 5xx errors.
- **Auth header:** `Authorization: Bearer <token>`.
- **Login** (`POST /auth/login`) returns `data.access_token`, `data.refresh_token` and `data.user`. Admin accounts (role `1`) are **refused** on the main site's login and must use the admin API. A signed-in admin gets a one-time code (60s) from `POST /auth/admin-handoff`, which the admin site exchanges at `POST /auth/handoff`.
- **Refresh** (`POST /auth/refresh-token`): send the **refresh** token as the Bearer token. It returns a new access token *and a new refresh token*. Refresh tokens **rotate**: each can be used only once. Concurrent refreshes must therefore be de-duplicated into one in-flight promise, or the second one will fail and log the user out.
- **Logout:** `POST /auth/logout` (current session) and `POST /auth/logout-all`. Sessions can be listed at `GET /auth/sessions` and revoked at `DELETE /auth/sessions/:id`.
- **Roles:** `USER = 0`, `ADMIN = 1` (numbers).
- **Rate limits:** auth routes are limited per minute, and 429 responses are possible. Show a "Too many attempts, try again in a minute" message; never auto-retry auth calls.
- **Journey AI:** `POST /journey/recommend` returns 503 with `fallback: "POST /journey/search"` when the AI service is down. Implement that fallback automatically.
- **Payments:** card numbers never leave the browser. Tokenize client-side (see `web/arrive-local/gateway.js`) and send only `{ token }` to `POST /payment/methods`. A 409 means the method already exists.

## Session storage (compatibility with the legacy site)

- The legacy key is `arrive_session` = `{ access, refresh, user }`. "Remember me" puts it in `localStorage`; otherwise it goes in `sessionStorage` (tab only). The admin site uses `arrive_admin_session` in `sessionStorage` only.
- Keep the same keys and semantics during the migration, so a user signed in on one frontend stays signed in on the other at the same origin.
- Preferences: `arrive_lang` (`'ar' | 'en'`) and `arrive_theme`. The base URL override is `localStorage.arrive_api`; the admin one is `arrive_admin_api`.
- Never log tokens, put them in URLs or store them anywhere else. Clear the session and the chat cache (`arrive_chat`) on logout.

## Implementation blueprint

```ts
// src/lib/api/client.ts (sketch: follow this shape)
export class ApiError extends Error {
  constructor(public status: number, message: string, public details: Record<string, unknown> = {}) { super(message); }
  get isNetwork() { return this.status === 0; }
  get isAuth() { return this.status === 401; }
}

const BASE = (localStorage.getItem('arrive_api') ?? import.meta.env.VITE_API_URL ?? 'http://localhost:3000').replace(/\/+$/, '');
let refreshing: Promise<void> | null = null;           // single-flight: refresh tokens rotate

async function request<T>(method: string, path: string, body?: unknown, opts: { auth?: boolean; retry?: boolean; signal?: AbortSignal } = {}): Promise<T> {
  const { auth = true, retry = true, signal } = opts;
  if (auth && refreshing) await refreshing.catch(() => {});
  const session = auth ? sessionStore.read() : null;
  if (auth && !session) throw new ApiError(401, 'Please sign in.');
  let res: Response;
  try {
    res = await fetch(BASE + path, {
      method, signal,
      headers: { ...(body !== undefined && { 'Content-Type': 'application/json' }), ...(session && { Authorization: `Bearer ${session.access}` }) },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
  } catch (e) {
    if ((e as Error).name === 'AbortError') throw e;
    throw new ApiError(0, "Can't reach the server.");
  }
  if (res.status === 401 && auth && retry) {
    await refreshSession();                       // throws + clears the session when the refresh fails
    return request<T>(method, path, body, { ...opts, retry: false });
  }
  const json = await res.json().catch(() => null);
  if (!res.ok) throw new ApiError(res.status, json?.error_message ?? `Request failed (${res.status})`, json?.isses);
  return json?.data as T;
}
```

- `refreshSession()` sets `refreshing ??= (async () => { … })().finally(() => (refreshing = null))`, posts to `/auth/refresh-token` with the refresh token, saves both new tokens, and on failure clears the session and emits a `session-expired` event that the auth provider turns into a redirect to sign-in with `?next=`.
- Feature API modules (`src/features/journey/api.ts` and so on) export small typed functions: `searchJourneys(body)`, `recommendJourneys(body)`, `bookJourney(proposalToken)`.
- Query hooks: `useQuery({ queryKey: ['wallet'], queryFn: getWallet })`. Use hierarchical keys (`['bookings', id]`). After a mutation, invalidate precisely (a top-up invalidates `['wallet']` and `['wallet','transactions']`).
- QueryClient defaults: `retry: (n, e) => !(e instanceof ApiError && e.status >= 400 && e.status < 500) && n < 2`, `staleTime` 30s for user data and 10 min for stations and lines, `refetchOnWindowFocus` on for notifications.
- Poll `GET /notification/unread-count` about every 60s while the tab is visible.

## Protected routes

- An `AuthProvider` exposes `{ user, status: 'loading'|'authenticated'|'anonymous', signIn, signOut }`, hydrated from storage at startup.
- `<RequireAuth>` shows a full-page skeleton while loading, redirects anonymous users to `/signin?next=<current path>`, and renders children otherwise.
- `<RequireRole role={1}>` is for admin-only screens. Client-side checks are UX only: the backend enforces permissions, so always handle 403 gracefully.
- After sign-in, honor `next` only for same-origin relative paths (to prevent open redirects).
- Onboarding gate: if `GET /user/profile-status` says the profile is incomplete, route to onboarding before the dashboard.

## Error mapping (what the UI shows)

| Status | UI behavior |
|---|---|
| 0 (network) | "Can't reach ARRIVE" with a retry. Keep the user's input. |
| 400 / 422 | Map `isses` and `error_message` to form fields with `setError`, or show inline. |
| 401 | Silent refresh, then retry once; if the refresh fails, go to sign-in. |
| 403 | "You don't have access" (or, for the admin handoff, a specific message). |
| 404 | A not-found state for the resource. |
| 409 | A specific conflict message (already exists, seat taken, already booked). |
| 429 | "Too many attempts. Try again in a minute." |
| 503 on `/journey/recommend` | Automatic fallback to `/journey/search` with a small "standard results" note. |
| 5xx | Generic friendly error with a retry. Never show `stack`. |

## Quality standards

- [ ] Every endpoint used exists in a controller and is cited in the feature's API file comment.
- [ ] No raw `fetch` outside `src/lib/api/`.
- [ ] Refresh is single-flight, and 401 retries happen at most once per request.
- [ ] Loading, error and empty states exist for every query; mutations disable their trigger while pending.
- [ ] No tokens in logs, URLs, query keys or error reports.
- [ ] Tested against the real backend (`npm run start:dev`), including with the backend stopped.

## Common mistakes to avoid

- Inventing endpoints or response fields "that probably exist".
- Reading `json.message` for errors. The field is `error_message`.
- Forgetting to unwrap `data`.
- Parallel 401s each triggering their own refresh. Because tokens rotate, this logs the user out.
- Sending the access token to `/auth/refresh-token`; it needs the refresh token.
- Letting admins sign in through the main `/auth/login`. It is refused by design; route them to the admin site.
- Sending card numbers to the backend.
- Hard-coding `http://localhost:3000` in components. It belongs in config only.
- CORS errors "fixed" in the frontend. The fix is `CORS_ORIGINS` / `ADMIN_CORS_ORIGINS` in the backend `.env`; tell the user rather than changing the backend without asking.

## Practical implementation

1. Read the controller and service for the feature and write down the exact request and response shape.
2. Add types or Zod schemas, then the API functions, then the query and mutation hooks.
3. Wire them into components with complete state handling.
4. Run the backend (`npm run start:dev`, and `npm run ai:start` for AI routes) and test the success path, a validation error, an expired access token (refresh) and backend-down.

Related skills: `react-expert`, `frontend-architecture`, `ui-ux-design`.
