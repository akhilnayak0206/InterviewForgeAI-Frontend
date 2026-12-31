# Architecture

Status: **approved by owner for Epic 0 (#3)** — D1, D8 and D9 (⚑) confirmed. Next.js 16 differs from older versions; conventions below were checked against `node_modules/next/dist/docs/` (e.g. `middleware` is now `proxy`).

## Guiding principles
1. Boring and small: few dependencies, one way to do each thing, so many small PRs stay consistent.
2. The backend contract (`docs/API.md`) is the source of truth; all backend knowledge lives in `src/lib/api/`, never in components.
3. Every feature is testable without a real LLM (stubbed network).

## Decisions

| # | Decision | Why | Rejected alternative |
|---|---|---|---|
| D1 ⚑ | **Browser calls the FastAPI backend directly**, Bearer token kept in `localStorage` behind a single `tokenStore` module | Simplest; SSE streams go straight to the browser (no proxy buffering); backend already allows CORS for `localhost:3000`. Local-first demo. | BFF with httpOnly cookie (safer against XSS, but needs Next route handlers to proxy every call incl. streams; ~2× the plumbing). Swappable later because only `tokenStore` + the API client know about tokens |
| D2 | Mostly **client components** for app pages; server components only for the static shell | Token lives in the browser, so server can't read it; auth guard is client-side. No `proxy.ts` auth (it can't see localStorage) | Server-side auth gating |
| D3 | **TanStack Query** for all REST data (queries + mutations); no global store | Already installed; handles cache, loading, errors, polling (job progress) | Redux/Zustand |
| D4 | **Custom `fetchSse` helper** (fetch + ReadableStream) wrapped by `useSseStream` hook | Endpoints are POST + Authorization header; `EventSource` can't do either | EventSource, third-party SSE libs |
| D5 | **Hand-written TS types** in `src/lib/api/types.ts` mirroring `docs/API.md` | OpenAPI doesn't describe the SSE event payloads; avoids codegen tooling | `openapi-typescript` (can be added later for REST types) |
| D6 | **Tailwind 4 + own small component kit** in `src/components/ui/`; native `<dialog>` for confirms | No extra runtime deps; agents can read the whole kit; native dialog gives focus trapping | shadcn/Radix (more deps and generated code) |
| D7 | **Playwright e2e with a stubbed API** (`page.route`); **Vitest** for pure logic (SSE parser, API client, error mapping) | Deterministic, no LLM cost; screenshots come from e2e runs | Real backend in every test (flaky, costs tokens) |
| D8 ⚑ | **CI stays light**: lint, typegen+tsc, build **plus `vitest run`** (fast, no browser). Playwright runs locally by the dev agent, screenshots go in the PR | Matches your rule: CI checks hygiene, local run proves behaviour | Playwright in CI |
| D9 | **`streamdown`** renders streamed text (markdown-safe while partial) inside our own `StreamingText` component; transport stays our `fetchSse` (D4) | Gives the ChatGPT-style "text appears as it's written" look for chat replies, interview feedback and the final report. Handles half-finished markdown without flicker. | **Vercel AI SDK** (`ai` + `@ai-sdk/react`, `useChat`): excellent, but expects its own stream protocol; our backend sends custom `{type:"token"}` / `{type:"stage"}` events over POST with Bearer auth, and the interview isn't a chat. Adapting it adds a layer for little gain. Plain `react-markdown` is the fallback if `streamdown` disappoints |

## Folder structure
```
src/
  app/
    layout.tsx                 root: fonts, providers
    (auth)/login, signup/      public pages (centred card layout)
    (app)/layout.tsx           guarded shell: nav bar + content
    (app)/page.tsx             dashboard (Epic 2)
    (app)/sessions/[id]/       session hub: layout.tsx = header, access/not-found/failed states, tabs; one folder per tab
    kit/                       /kit: every UI component and variant, dev only (404 in production)
  components/ui/               Button, Input, Card, Spinner, EmptyState, LoadError, PageHeading, Toast, ConfirmDialog, StreamingText
  features/<epic>/             feature components + hooks (auth, sessions, documents, interview, chat)
  lib/
    config.ts                  validated env (NEXT_PUBLIC_API_URL)
    api/client.ts              request(), adds base URL, Bearer, JSON/form, parses errors
    api/errors.ts              ApiError {status, message, fieldErrors?}
    api/types.ts               DTOs from docs/API.md
    api/<domain>.ts            sessions.ts, documents.ts, jobs.ts, auth.ts (one function per endpoint)
    sse.ts                     fetchSse() async generator of parsed events
    sseStream.ts               stream state machine (status, events, error, abort), no React
    useSseStream.ts            hook over sseStream: start(chatStreamTarget(...)), aborts on unmount
    auth/tokenStore.ts         get/set/clear token (only place touching localStorage)
    auth/AuthProvider.tsx      useAuth(): user, status, logout. A 401 clears tokenStore, which signs out everywhere
e2e/
  fixtures.ts                  mockApi(), signedIn fixture, sse() response builder
  *.spec.ts
```

## Conventions the dev agent must follow
- Components never call `fetch`; they use hooks from `features/*` that call `lib/api/*`.
- **Trailing slashes:** only `lib/api/*` builds URLs, and it uses the paths exactly as in `docs/API.md` (collection routes end in `/`, interview route does not).
- **Login is form-encoded** (`username` = email); everything else JSON; upload is multipart field `file`.
- **Errors:** every failure becomes `ApiError`; UI shows `error.message`. 422 `detail[]` is mapped to `fieldErrors`. SSE `error` events surface as the same type. HTTP 200 with a stream `error` event is still an error.
- **401** anywhere → clear token, redirect to `/login?reason=expired`. Pages under `(app)` are guarded by `features/auth/AuthGuard`; nothing else needs to check. Pages under `(auth)` sit behind the opposite, `features/auth/GuestOnly`: anyone with a token goes to `/`. Every page in both groups exports `instant = false` (the guard hides it during prerendering).
- **Forms:** plain `<form noValidate>` read with `FormData`, a TanStack mutation, `useFieldErrors` for messages and focus, `FormError` for a failed request. No form library. A 422 or 409 on a field is shown in our own words, not the backend's. Emails always go through `normalizeEmail`.
- **Loading/empty/error:** every data view renders all three using the kit (`Loading`, `EmptyState`, `LoadError`). The failure text is always "Could not load …", never the server's own.
- **Page headings:** the `<h1>` is always `PageHeading`. It takes the focus after moving to a page, unless something visible has it (such as a tab).
- **Session tabs:** each tab is a route, `/sessions/[id]/<segment>`. To add one: a line in `features/sessions/sections.ts` and a `page.tsx` in its folder. `/sessions/[id]` redirects to the first. A tab only mounts (and requests) once the session has loaded, so it never handles "no access" or "not found". It starts at `<h2>` and sets no `metadata` title: the layout owns both the `<h1>` and the title.
- **Results of an action:** `useToast()` works on every page (`ToastProvider` is in `app/providers.tsx`). Ask first with `useConfirm()`, with `danger: true` for anything that cannot be undone.
- **Streams:** abort on unmount (`AbortController`); never lose a typed answer on failure.
- **Interview:** `features/interview/useInterview` owns it. The screen shows the server's state (`GET …/interview`, or the `done` event of a turn), kept in one query. A turn is `turn.run(request)`: it asks for the state first, sends only what fits it (`requestFor`), and after any failure asks again. Nothing is ever sent without a click. An answer names its question and is only sent while that question is open. Typed answers live in `features/interview/drafts`, in memory: they survive moving around in the app, and closing or reloading the browser page asks first while one is unsent. To add a step, extend `requestFor`, `NEXT_STEP` and the views in `InterviewSection`.
- **Chat:** `features/chat/useChat` owns it. What is sent from the page is a `Turn`; `conversation()` merges turns with the saved messages, so nothing shows twice and a saved message takes over under the same React key. `useFollowEnd` keeps the page at the end until the reader scrolls up.
- **Tests:** each story ships a Playwright spec per acceptance criterion with stubbed API, screenshots via `page.screenshot` into `test-results/`.
- **Env:** `NEXT_PUBLIC_API_URL` only, read through `lib/config.ts`. Never commit `.env*`.
- No new dependency without saying why in the PR.

## Backend facts that shape the frontend (see docs/API.md)
No refresh token (6 h expiry); an interrupted interview looks the same as one that is running (see "Interview"); chat and interview share one transcript; rate-limit helpers aren't attached; CORS default only allows `http://localhost:3000`.

## Known limits / revisit later
- localStorage token (D1) is XSS-exposed; revisit with a BFF ticket before any real deployment.
- Hand-written types can drift; consider generated REST types once the backend stabilises.
