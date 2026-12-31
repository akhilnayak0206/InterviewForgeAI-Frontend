# Frontend plan

Status: **no frontend exists.** Stack below is a proposal (backend CORS default is `localhost:3000`, which fits Next.js) — confirm with the user before scaffolding.

## Proposed stack
Next.js (App Router) + TypeScript + Tailwind + TanStack Query. Folder: `frontend/`. API base from `NEXT_PUBLIC_API_URL` (default `http://127.0.0.1:8000/api/v1`). Types hand-written from `docs/API.md` (or generated from `/openapi.json` with `openapi-typescript`). E2E: Playwright.

## Architecture rules
- `lib/api/` (T3, #14): `client.ts` is the single fetch wrapper — attaches Bearer token, parses `{detail}` errors into `ApiError` (`errors.ts`; 422 → `fieldErrors`), calls `onUnauthorized` once per 401 on authenticated calls (not signup/login). The auth layer (T7) clears the token and redirects. Per-domain functions (`auth.ts`, `sessions.ts`, `messages.ts`, `chat.ts`, `interview.ts`, `documents.ts`, `jobs.ts`, `health.ts`) take the client as first argument and mirror `docs/API.md`. `types.ts` holds the DTOs. `config.ts` validates `NEXT_PUBLIC_API_URL` on first use. `index.ts` exports the app client. `/` and `/health` use the origin, not `/api/v1`.
- `lib/sse.ts`: POST-SSE reader (fetch + ReadableStream, buffer on `\n\n`, parse `data: ` JSON, AbortController support). Used by chat stream and interview.
- Token storage: localStorage for v1 (no refresh endpoint, 6 h expiry). Login body is **form-urlencoded** with field `username`.
- Always use trailing slashes exactly as in `docs/API.md`.

## Routes / screens
| Route | Purpose | APIs |
|---|---|---|
| `/signup`, `/login` | auth | signup, login, me |
| `/` (dashboard) | session list, new session, delete | sessions CRUD |
| `/sessions/[id]` | session hub. Built (#41): title, status, date, "no access" and "not found". A layout with tabs as routes (#46, see "Session tabs" in `ARCHITECTURE.md`); opens on Interview. Chat · History come with their epics | all |
| `/sessions/[id]/interview` | Built (#50): resume text (pasted or from a document) and number of questions → progress → question; continue after a failure or reload; report when finished. To come (#51): answer box → feedback+score | `/interview` GET + SSE, documents |
| Chat tab | streaming chat bubbles | `/chat/stream` |
| `/sessions/[id]/documents` | Built (#46): add a resume or JD (pick or drop), list with status and plain failure reasons. Read the text of a document in a dialog, and delete it (#47). To come: Embed + job progress (#48) | documents, jobs |
| History tab | transcript | messages |

## Build order
1. Scaffold + env + api/sse libs  2. Auth + guard  3. Sessions list/create/delete  4. Documents + embed/job polling  5. Interview flow  6. Chat  7. History, empty/error/loading states  8. Playwright e2e for journeys in `docs/API.md`.

## Test plan (automation)
Playwright against local stack: signup→login→create session→upload sample PDF→embed→interview (answer 1–2 questions with `max_questions=2`)→report→delete session. LLM-dependent steps need real keys; otherwise stub with `page.route`. Sample PDFs exist in `interviewforgeai_backend/uploads/` (user data — copy, don't modify).

## Backend gaps / questions (found while reading the code)
- **A running interview turn can't be told from a stopped one** (#50): `GET /sessions/{id}/interview` says `interrupted` for both, and nothing stops two turns from running at once. Pressing Continue while another window is still working would run the same steps twice. The UI never sends by itself and keeps looking for the result. A `running` status, or refusing a second turn, would close it.
- **An interrupted interview doesn't say which question it was at** (#51): `GET /sessions/{id}/interview` leaves out `current_question` and `question_number` then. After a failure the app shows the question and answer it still remembers, but after a reload it can only offer Continue (the answer is in History).
- **Asking for a chat reply again stores the message twice** (#52): every `POST …/chat/stream` saves its text, also when the AI failed the time before. The chat shows it once until the page is reloaded; after that Chat and History show both, and the AI sees both. A way to ask for a reply to the last message, or a client-made message id, would close it.
- Rate-limit dependencies exist but aren't wired to routes.
- No refresh token, no session rename/update.
- The interview stream also emits a `__interrupt__` stage when it pauses for an answer. Ignore it in the UI.
- Interview SSE errors arrive as HTTP 200 + `error` event; chat too.
- Duplicate upload → 409 (UI should say "already uploaded").
- **Emails are case-sensitive** (checked live in #35: the same address in capitals gets a 401). The app lowercases every email, so an account created outside the app with capitals cannot log in here. The backend should normalise emails.
- **A document can stay on `embedding` forever** (#48): when the worker crashes midway, `/embed` refuses the document (400) and nothing in the backend runs `app/jobs/recovery.py` by itself. The UI gives up after 10 minutes without news and says to delete the file and add it again. Also, `/embed` accepts a second request while one is waiting; the UI looks for a running job first, but two requests at the same moment still both run.
- A failed document's `error_message` can contain a server path (damaged PDF). The UI only shows messages it knows. The 409 for a duplicate doesn't say which document matched, so the UI finds it by size.
- `.env.example` lists origins 3000 and 5173; actual default is 3000 only.
- Frontend (T3): `.env.example` does not exist in the repo, and `.gitignore`'s `.env*` would hide it anyway. Local setup has to say to set `NEXT_PUBLIC_API_URL` in `.env.local`.
- Frontend (T3): shapes that `docs/API.md` leaves open are typed as assumptions: `interview` `done.current_question` / `previous_feedback` as `string`, `Job.payload` / `result` as objects. Confirm against the backend.
- Frontend (T3): `/health` and `/` are documented as non-prefixed routes. Confirm they stay at the origin.
