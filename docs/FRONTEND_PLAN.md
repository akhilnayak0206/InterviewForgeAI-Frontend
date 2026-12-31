# Frontend plan

Status: **every planned screen is built** (epics 0 to 7). How the code is organised: `ARCHITECTURE.md`.

## Stack
Next.js (App Router) + TypeScript + Tailwind + TanStack Query, in its own repo. API base from `NEXT_PUBLIC_API_URL`. Types hand-written from `docs/API.md`. E2E: Playwright.

## Architecture rules
- `lib/api/` (T3, #14): `client.ts` is the single fetch wrapper — attaches Bearer token, parses `{detail}` errors into `ApiError` (`errors.ts`; 422 → `fieldErrors`), calls `onUnauthorized` once per 401 on authenticated calls (not signup/login). The auth layer (T7) clears the token and redirects. Per-domain functions (`auth.ts`, `sessions.ts`, `messages.ts`, `chat.ts`, `interview.ts`, `documents.ts`, `jobs.ts`, `health.ts`) take the client as first argument and mirror `docs/API.md`. `types.ts` holds the DTOs. `config.ts` validates `NEXT_PUBLIC_API_URL` on first use. `index.ts` exports the app client. `/` and `/health` use the origin, not `/api/v1`.
- `lib/sse.ts`: POST-SSE reader (fetch + ReadableStream, buffer on `\n\n`, parse `data: ` JSON, AbortController support). Used by chat stream and interview.
- Token storage: localStorage for v1 (no refresh endpoint, 6 h expiry). Login body is **form-urlencoded** with field `username`.
- Always use trailing slashes exactly as in `docs/API.md`.

## Routes / screens
| Route | Purpose | APIs |
|---|---|---|
| `/signup`, `/login` | auth | signup, login, me |
| `/` (dashboard) | session list, new session, delete | sessions |
| `/sessions/[id]` | title, status, date, "no access" and "not found". A layout with tabs as routes (see "Session tabs" in `ARCHITECTURE.md`); opens on Interview | sessions |
| `/sessions/[id]/interview` | (#50, #51) resume text (pasted or from a document) and number of questions → progress → question → answer → score and feedback with the next question → report; continue after a failure or reload; typed answers are kept inside the app, and closing the page asks first | `/interview` GET + SSE, documents |
| `/sessions/[id]/chat` | (#52) the whole conversation of the session, opens at the latest message; replies written as they arrive, Stop, Send again after a failure, suggestions in a new session | `/chat/stream`, messages |
| `/sessions/[id]/documents` | (#46, #47, #48) add a resume or JD (pick or drop), list with status and plain failure reasons, read the text in a dialog, delete. Preparing for the interview starts by itself after an upload and is followed until ready or failed; Prepare / Try again for the rest | documents, jobs |
| `/sessions/[id]/history` | (#49) the transcript, oldest at the top, latest 50 first, "Load earlier". `features/messages/` is shared with Chat | messages |

## Tests
- `e2e/` runs against a stubbed API: a spec per story, plus `quality.spec.ts`, which checks every page and state for its title, accessibility (axe, light and dark), phone width and the shared failure message. **A new page or state gets a line there.**
- `e2e/live/` runs against the real backend and AI (`docs/RUNNING.md`). Interviews and chat use real AI requests, and the provider may allow few a day.
- `e2e/keyboard-journey.ts` is the whole journey with the keyboard only, used by both.

## Backend gaps / questions (found while reading the code)
- **A running interview turn can't be told from a stopped one** (#50): `GET /sessions/{id}/interview` says `interrupted` for both, and nothing stops two turns from running at once. Pressing Continue while another window is still working would run the same steps twice. The UI never sends by itself and keeps looking for the result. A `running` status, or refusing a second turn, would close it.
- **An interrupted interview doesn't say which question it was at** (#51): `GET /sessions/{id}/interview` leaves out `current_question` and `question_number` then. After a failure the app shows the question and answer it still remembers, but after a reload it can only offer Continue (the answer is in History).
- **Asking for a chat reply again stores the message twice** (#52): every `POST …/chat/stream` saves its text, also when the AI failed the time before. The chat shows it once until the page is reloaded; after that Chat and History show both, and the AI sees both. A way to ask for a reply to the last message, or a client-made message id, would close it.
- Rate-limit dependencies exist but aren't wired to routes.
- No refresh token, no session rename/update.
- The interview stream also emits a `__interrupt__` stage when it pauses for an answer. Ignore it in the UI.
- Interview SSE errors arrive as HTTP 200 + `error` event; chat too.
- Duplicate upload → 409 (UI should say "already uploaded").
- **A document can stay on `embedding` forever** (#48): when the worker crashes midway, `/embed` refuses the document (400) and nothing in the backend runs `app/jobs/recovery.py` by itself. The UI gives up after 10 minutes without news and says to delete the file and add it again. Also, `/embed` accepts a second request while one is waiting; the UI looks for a running job first, but two requests at the same moment still both run.
- A failed document's `error_message` can contain a server path (damaged PDF). The UI only shows messages it knows. The 409 for a duplicate doesn't say which document matched, so the UI finds it by size.
- `.env.example` lists origins 3000 and 5173; actual default is 3000 only.
