# Frontend plan

Status: **no frontend exists.** Stack below is a proposal (backend CORS default is `localhost:3000`, which fits Next.js) — confirm with the user before scaffolding.

## Proposed stack
Next.js (App Router) + TypeScript + Tailwind + TanStack Query. Folder: `frontend/`. API base from `NEXT_PUBLIC_API_URL` (default `http://127.0.0.1:8000/api/v1`). Types hand-written from `docs/API.md` (or generated from `/openapi.json` with `openapi-typescript`). E2E: Playwright.

## Architecture rules
- `lib/api.ts`: single fetch wrapper — attaches Bearer token, parses `{detail}` errors, on 401 clears token → `/login`.
- `lib/sse.ts`: POST-SSE reader (fetch + ReadableStream, buffer on `\n\n`, parse `data: ` JSON, AbortController support). Used by chat stream and interview.
- Token storage: localStorage for v1 (no refresh endpoint, 6 h expiry). Login body is **form-urlencoded** with field `username`.
- Always use trailing slashes exactly as in `docs/API.md`.

## Routes / screens
| Route | Purpose | APIs |
|---|---|---|
| `/signup`, `/login` | auth | signup, login, me |
| `/` (dashboard) | session list, new session, delete | sessions CRUD |
| `/sessions/[id]` | session hub: tabs Interview · Chat · Documents · History | all |
| Interview tab | resume paste/select doc → question card → answer box → feedback+score → final report | `/interview` SSE |
| Chat tab | streaming chat bubbles | `/chat/stream` |
| Documents tab | upload resume/JD (drag-drop), status chip, Embed button, job progress | documents, jobs |
| History tab | transcript | messages |

## Build order
1. Scaffold + env + api/sse libs  2. Auth + guard  3. Sessions list/create/delete  4. Documents + embed/job polling  5. Interview flow  6. Chat  7. History, empty/error/loading states  8. Playwright e2e for journeys in `docs/API.md`.

## Test plan (automation)
Playwright against local stack: signup→login→create session→upload sample PDF→embed→interview (answer 1–2 questions with `max_questions=2`)→report→delete session. LLM-dependent steps need real keys; otherwise stub with `page.route`. Sample PDFs exist in `interviewforgeai_backend/uploads/` (user data — copy, don't modify).

## Backend gaps / questions (found while reading the code)
- No endpoint to fetch interview state/current question after reload (reconstruct from messages; verify `persist_question`).
- Rate-limit dependencies exist but aren't wired to routes.
- No refresh token, no session rename/update.
- Interview SSE errors arrive as HTTP 200 + `error` event; chat too.
- Duplicate upload → 409 (UI should say "already uploaded").
- `.env.example` lists origins 3000 and 5173; actual default is 3000 only.
