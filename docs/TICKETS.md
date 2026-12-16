# Ticket plan

Source of truth for tickets is GitHub Issues; this file is the architect's ordered plan and is updated as epics are broken down.

## Epic 0 — Foundation (#3) — all labelled `enabler`, issues #12–#18 created, none `ready` yet

Order matters: T1 and T2 first; then T3, T4, T5 can run in parallel; T6 and T8 after T5; T7 last.

### T1 (#12). Test harness: Vitest + Playwright fixtures + CI unit step
- Add Vitest (jsdom not needed; node env) with `npm test`; add `vitest run` to CI.
- `e2e/fixtures.ts`: `mockApi(page, routes)` using `page.route` against `NEXT_PUBLIC_API_URL`; `signedIn` fixture (sets token before load); `sseBody(events[])` helper returning `text/event-stream`.
- Convention for screenshots (`test-results/<spec>-<step>.png`).
- **AC:** `npm test` passes with one sample unit test · sample e2e uses `mockApi` and takes a screenshot · CI runs lint, tsc, build, vitest.
- Blocked by: none.

### T2 (#13). App shell and route groups
- Replace default home with `(auth)` and `(app)` route groups, root layout (title "InterviewForge", fonts), global tokens in `globals.css` (colour, spacing, radius), top nav bar (logo, placeholder user menu) in `(app)/layout.tsx`, 404 page.
- `/login`, `/signup` render placeholder cards (real forms are Epic 1); `/` renders an empty dashboard placeholder.
- **AC:** each of `/`, `/login`, `/signup` renders in its layout · nav is visible only in `(app)` · screenshots of all three · no default Next.js boilerplate left.
- Blocked by: none (can run with T1).

### T3 (#14). API client, errors, config, types
- `lib/config.ts` (fails loudly if `NEXT_PUBLIC_API_URL` missing), `lib/api/client.ts`, `errors.ts`, `types.ts`, per-domain endpoint functions for every endpoint in `docs/API.md` (typed, no UI).
- **AC (Vitest, fetch mocked):** Bearer header attached when a token exists · `{detail:"msg"}` → `ApiError.message` · 422 `detail[]` → `fieldErrors` · 401 triggers the unauthorized callback once · login sends form-encoded body · collection URLs end in `/` exactly as documented.
- Blocked by: T1.

### T4 (#15). SSE stream reader
- `lib/sse.ts` `fetchSse(url, {method, body, token, signal})` async generator yielding parsed JSON events; `useSseStream` hook that exposes `status`, `events`, `error`, `abort()`.
- **AC (Vitest):** events split across chunks are reassembled · multiple events in one chunk are all emitted · `{"type":"error"}` is yielded and surfaced as `ApiError` by the hook · abort stops the stream without throwing to the UI · non-200 responses throw `ApiError`.
- Blocked by: T3.

### T5 (#16). UI kit v1 — primitives
- `Button` (primary/secondary/ghost, loading state), `Input` (label, error text), `Card`, `Spinner`, `EmptyState`. Keyboard focus styles, accessible labels.
- Dev-only `/_kit` page showing all components (excluded from nav) so reviewers can see them.
- **AC:** each component renders its variants on `/_kit` · screenshot of `/_kit` · inputs expose label and error via aria attributes.
- Blocked by: T2.

### T6 (#17). UI kit v1 — feedback (Toast + ConfirmDialog)
- `ToastProvider` + `useToast()` (success/error, auto-dismiss, `role="status"`), `ConfirmDialog` on native `<dialog>` (confirm/cancel, focus returns, Esc closes).
- **AC:** toast appears and dismisses · confirm resolves true/false · Esc cancels · demonstrated on `/_kit` with screenshots.
- Blocked by: T5.

### T7 (#18). Auth plumbing and route guard (no login UI)
- `tokenStore`, `AuthProvider` (`user`, `status: loading|signedIn|signedOut`, `logout()`), `useAuth`, `(app)` layout guard, global 401 handler wired to T3 callback, `?reason=expired` message placeholder on `/login`.
- **AC (Playwright, stubbed):** signed-out visit to `/` redirects to `/login` · with a stored token and `GET /auth/me` stubbed, `/` renders and nav shows the user's name · stubbed 401 from any call clears the token and lands on `/login?reason=expired` · logout clears token.
- Blocked by: T2, T3.

### T8 (#19). StreamingText component
- Add `streamdown`; `components/ui/StreamingText.tsx` takes `text` (growing string) and `isStreaming`, renders markdown progressively with a subtle caret while streaming. Showcased on `/_kit` with a fake token stream.
- Keep it presentational: it never fetches; chat/interview feed it from `useSseStream` (T4).
- **AC:** text grows token by token without layout jump · partial markdown (open code fence, half a list) renders without errors · caret disappears when `isStreaming` is false · screenshot mid-stream and finished on `/_kit`.
- Blocked by: T5.

## Next
Epic 1 (Auth, #4): PM writes stories → architect adds technical notes. Then Epics 2, 3, … in order.
