# Running the stack

Backend dir: `interviewforgeai_backend/`. Needs Postgres (pgvector) + Redis + API (+ ARQ worker for embeddings).

**Docker (all-in-one)**: copy `.env.docker.example` → `.env.docker`, fill secrets, then
`docker compose up` (dev hot reload: `docker compose -f docker-compose.yml -f docker-compose.dev.yml up`).
Host ports: Postgres **5433**, Redis **6380**, API **8000**.

**Local**: `uv run uvicorn app.main:app --reload` and, separately, `uv run arq app.jobs.worker.WorkerSettings`.
Migrations: `uv run alembic upgrade head`.

**Smoke test**: `curl -s localhost:8000/health` (expect `status: healthy`), open `http://localhost:8000/docs`.

**Required env for full features**: `DATABASE_URL`, `JWT_SECRET_KEY`, `OPENAI_API_KEY` (or `ANTHROPIC_API_KEY` + `LLM_PROVIDER=anthropic`), `OPENROUTER_API_KEY` + `OPENROUTER_BASE_URL` (embeddings), `ALLOWED_ORIGINS` must include the frontend origin (default only `http://localhost:3000`).

**Test user for UI automation**: sign up a throwaway account through the API (`POST /api/v1/auth/signup`) on the local dev stack; don't use real credentials.

## Live runs (real backend) — used for PR screenshots
- `scripts/stack.sh up` starts Postgres, Redis, API and worker from the backend repo (`BACKEND_DIR`, default `../interviewforgeai_backend`) and waits for `/health`; `scripts/stack.sh status` checks. Stopping is manual (`docker compose … down` in the backend repo).
- `scripts/live-e2e.sh` runs the `live` Playwright project (`e2e/live/`) on **port 3000** (the backend's CORS only allows that origin), one run at a time. It signs up a throwaway user per test and saves `test-results/live-*.png`.
- LLM-backed flows (interview, chat) are real and cost tokens: keep them short.

## Frontend env
Create `.env.local` once per checkout with `NEXT_PUBLIC_API_URL=http://127.0.0.1:8000/api/v1`, then restart `npm run dev`. Without it every signed-in page shows "NEXT_PUBLIC_API_URL is not set". Playwright runs use that address by default.
