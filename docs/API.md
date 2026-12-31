# InterviewForgeAI — API reference (for frontend work)

Source of truth is the code (`interviewforgeai_backend/app/routes/*`, `app/documents/router.py`, `app/schemas/*`).
Live OpenAPI: `http://127.0.0.1:8000/docs` and `/openapi.json` once the backend runs.
**If this doc and the code disagree, the code wins — update this doc.**

- Base URL: `http://127.0.0.1:8000` · API prefix: `/api/v1` (all paths below are relative to it)
- Non-prefixed: `GET /` (hello), `GET /health` (db + redis status; 503 if DB down)
- CORS: allowed origins come from `ALLOWED_ORIGINS` env (default only `http://localhost:3000`); credentials allowed.
- IDs are UUIDs, timestamps ISO-8601 UTC.

## Conventions
- **Auth**: `Authorization: Bearer <jwt>` on everything except signup/login. Token lifetime 360 min. **No refresh token** — on 401 send the user to login.
- **Errors**: `{"detail": "message"}`; validation errors (422) are `{"detail": [{loc, msg, type}, ...]}`. Unhandled → 500 `{"detail":"Internal server error"}`.
- **Trailing slashes**: collection routes are defined with a trailing slash (`/sessions/`, `/sessions/{id}/messages/`, `/sessions/{id}/chat/`, `/jobs/`, `/documents/`). Missing slash → 307 redirect (can drop the Authorization header in some clients). **Always use the slash exactly as listed.** The interview route has none: `/sessions/{id}/interview`.
- **Pagination**: `?page=1&page_size=20` → `{items, total, page, page_size}`. Max `page_size` 100 (messages default 50).
- **Ownership**: other user's resource → 403 (sessions, documents), 404 (jobs).
- **Soft delete**: deleted sessions/documents disappear from lists.
- **Rate limiting**: helpers exist in `app/redis/deps.py` (chat 20/min, embed 5/min, auth 10/min) but are **not currently attached to any route** (verified by grep). Don't build UI for 429-with-Retry-After yet, but chat can still return 429 from the LLM provider.

## Auth
| Method | Path | Body | Returns |
|---|---|---|---|
| POST | `/auth/signup` | JSON `{email, password(min 8), full_name?(≤256)}` | 201 `User`. **No token** — must log in after. 409 if email exists |
| POST | `/auth/login` | **form-urlencoded** `username=<email>&password=...` (NOT JSON) | `{access_token, token_type:"bearer"}`; 401 `Incorrect email or password.` The email is compared case-sensitively, so the app sends it trimmed and in lowercase |
| GET | `/auth/me` | — | `User` |
| GET | `/users/{user_id}` | — | `User`; 403 unless it is yourself (prefer `/auth/me`) |

Emails ending in reserved names (`.test`, `.example`, `.invalid`, `.localhost`) are rejected with 422 — use a normal-looking domain like `example.com` in tests (verified against the live backend).

`User = {id, email, full_name|null, is_active, created_at, updated_at}`

## Sessions (an interview "workspace")
| Method | Path | Notes |
|---|---|---|
| POST | `/sessions/` | `{title?: "Untitled Session"(≤256)}` → 201 `Session` |
| GET | `/sessions/?page&page_size` | `{items: Session[], total, page, page_size}` |
| GET | `/sessions/{id}` | 403 someone else's, 404 deleted or unknown, 422 when the id is not a UUID (technical message, don't show it) |
| DELETE | `/sessions/{id}` | soft-deletes session + its messages and documents, no restore; returns the Session. 404 when already deleted |

`Session = {id, user_id, title, status: draft|active|completed|archived, summary|null, created_at, updated_at}`
(No update/rename endpoint exists. A newly created session has `status: "active"` — verified against the live backend. Whether the workflow ever changes it afterwards was not verified.)

## Messages (stored transcript)
| Method | Path | Notes |
|---|---|---|
| POST | `/sessions/{sid}/messages/` | `{role: user|assistant|system, content (1–50000)}` → 201 |
| GET | `/sessions/{sid}/messages/?page&page_size` | transcript, **newest first** (default size 50), so page 1 is the latest messages and page 2 is older. New messages push older ones to the next page: de-duplicate by `id` |

`Message = {id, session_id, role, content, created_at}`
Chat and interview endpoints persist messages themselves — the UI normally only **reads** this list (e.g. to reload history). Saved from an interview: the resume and answers (`user`), the questions and the final report (`assistant`). The score and feedback after each answer are not. `content` can be only spaces.

## Free chat with the AI interviewer (title of session = topic)
| Method | Path | Notes |
|---|---|---|
| POST | `/sessions/{sid}/chat/` | `{content (1–50000)}` → `{message: Message, usage:{prompt_tokens, completion_tokens, total_tokens}}`. 429 / 502 on LLM errors |
| POST | `/sessions/{sid}/chat/stream` | same body → **SSE** (see below) |

Chat SSE events (each `data: {json}\n\n`):
- `{"type":"token","content":"..."}` — repeated
- `{"type":"done","message_id":"<uuid>"}` — final; AI message already saved
- `{"type":"error","detail":"..."}` — failure mid-stream (HTTP status is still 200!)
The user message is saved before the model is called; the assistant message is saved even on client disconnect or an AI failure (as far as it got; nothing if no word had arrived). Sending the same text again stores it again. `error` texts are technical: don't show them.

## Structured interview workflow (LangGraph) — the main product flow
`POST /sessions/{sid}/interview` — **one endpoint for the whole lifecycle**, returns SSE.

Body `{resume_text?(≥50 chars), answer?(≥1), max_questions?: 5 (1–20)}`
- **Turn 1** (`not_started`): send `resume_text` (+ `max_questions`). Graph: load_session → retrieve_context → analyze_resume → extract_skills → determine_difficulty → generate_question → persist_question → wait_for_answer (pauses).
- **Turn 2..N** (`waiting_for_answer`): send `answer`. Graph: load_session → retrieve_context → evaluate_answer → generate_feedback → (generate_question → persist_question → wait_for_answer) or (generate_report → persist_results → END).
- **After a failed or cut-off turn** (`interrupted`): send anything, `{}` is enough. It continues from the step that did not finish, with the resume or answer the server saved. The text sent is ignored.
- The server decides by its own saved state, not by the body. Sending no `answer` while it waits for one → SSE error.
- Already finished → SSE error `This interview is already completed. Start a new session.`
- Each stage runs once per turn, and question numbers start at 1.
- `resume_text` or `answer` over 50,000 characters always fails (it is saved as a message), so the app checks that first. An `answer` of only spaces is accepted; the app refuses it.
- Closing the connection stops the turn on the server (seen live in #50); it stays `interrupted` until the next POST.

SSE events:
- `{"type":"stage","stage":"<node name>","data":{...node output...}}` — progress; use for a stepper/loader. `data` keys by node: `resume_analysis`, `skills[]`, `difficulty`, `current_question`, `questions_asked[]`, `question_number`, `current_evaluation`, `current_score`, `scores[]`, `current_feedback`, `final_report`, `is_complete`, `resume_context`, `jd_context`. Internal keys are stripped. Treat unknown keys/stages as optional.
- `{"type":"done", ...}` — last event of the turn:
  - `is_complete: bool`
  - if continuing: `current_question`, `question_number`, `max_questions`
  - if an answer was just graded: `previous_feedback`, `previous_score` (0–100)
  - if complete: `final_report` (text), `average_score` (int)
- `{"type":"error","detail":"..."}` — HTTP status is still 200, and the text is technical (`Workflow failed: ...`): don't show it. A connection can also end without `done` or `error`.
- `__interrupt__` is sent as a stage when the interview pauses for an answer. Ignore it.

**Frontend must use `fetch` + `ReadableStream` (not `EventSource`)** — these are POST requests needing an Authorization header. Split on `\n\n`, strip `data: `, `JSON.parse`. Handle events that arrive split across chunks.

### Current state
`GET /sessions/{sid}/interview` (no trailing slash) → `{status, is_complete, ...}`. Use it on page load and after any lost connection, before deciding what to send.

| `status` | Meaning | Other fields |
|---|---|---|
| `not_started` | nothing saved yet | — |
| `waiting_for_answer` | paused at a question | `current_question`, `question_number`, `max_questions` |
| `interrupted` | the last turn failed or was cut off, **or is running right now** (the two look the same) | — |
| `completed` | finished | `final_report`, `average_score` |

`previous_feedback` and `previous_score` are there as soon as an answer was graded. Errors as for `GET /sessions/{id}` (403, 404, 422).

### RAG hookup
The workflow retrieves from the user's **indexed** documents linked to the session: upload with `?session_id=<sid>` and run `/embed` *before* turn 1 (the app does that by itself after an upload). Without indexed docs it falls back to just `resume_text` (graceful).

## Documents
| Method | Path | Notes |
|---|---|---|
| POST | `/documents/upload?document_type=resume\|job_description[&session_id=<uuid>]` | `multipart/form-data`, field **`file`**. resume = PDF only; JD = PDF or `.txt`. ≤10 MB, PDF magic bytes checked. Synchronous extraction. 201 `Document`. 400 bad type/empty, 413 too big, **409 duplicate file** (same contents in the same session, also as the other type or if the first one failed). An unreadable file is a **201 with `status: "failed"`**. The part's type must be exactly `application/pdf` or `text/plain`: a charset is refused |
| GET | `/documents/?session_id&document_type&page&page_size` | list |
| GET | `/documents/{id}` | `Document` + `extracted_text` (plain text with line breaks; null when nothing could be read). 403 someone else's, 404 deleted or unknown |
| DELETE | `/documents/{id}` | soft-delete, no restore; returns the Document. 404 when already deleted. The same file can be added again afterwards |
| POST | `/documents/{id}/embed` | Prepares a document for the interview. 202 `Job`. Allowed for `processed`, `indexed` (embeds again) and `failed` documents that have text; else 400. A second request while one is waiting is accepted and runs twice, so don't send it |

`Document = {id, user_id, session_id|null, document_type, original_filename, mime_type, file_size, status, page_count|null, error_message|null, created_at, updated_at}`
`status`: `uploading → uploaded → extracting → processed → embedding → indexed` (or `failed` — `error_message` can contain server paths, so only show known ones). `failed` has two meanings: the file couldn't be read, or, when `error_message` starts with `Embedding failed:`, it was read but couldn't be prepared. Between `/embed` and the worker picking the job up it is still `processed`, and between two attempts it is `failed`, so ask the jobs as well.

## Jobs (background work, ARQ worker must be running)
| Method | Path | Notes |
|---|---|---|
| GET | `/jobs/?job_type&status&page&page_size` | list own jobs, newest first, for all sessions. `payload.document_id` says which document |
| GET | `/jobs/{id}` | one job. The app polls the list instead, because it also has to find the jobs after a refresh |

`Job = {id, user_id, job_type:"embed_document", status: pending|running|completed|failed|dead, payload, result|null, error|null, progress(0–100), progress_message|null, attempts, max_attempts, created_at, started_at|null, completed_at|null}`
`pending → running → completed`, or `failed` and tried again by itself after a few seconds, then `dead` after 3 attempts: only `completed` and `dead` are the end. `started_at` is the current attempt. `progress` jumps from 25 to 100. Without the worker, jobs stay `pending` forever; when it crashes midway, the job stays `running` and the document `embedding`, and `/embed` then refuses it.

## Typical user journeys (what the UI must cover)
1. **Onboarding**: signup → login → store token → `/auth/me`.
2. **New interview**: create session → (optional) upload resume/JD with `session_id` → it is prepared by itself (embed + poll) → interview turn 1 with resume text (prefill from document `extracted_text`) → answer loop → final report.
3. **History**: list sessions → open one → read messages.
4. **Free chat**: session → `/chat/stream`.
5. **Housekeeping**: delete session/document.
