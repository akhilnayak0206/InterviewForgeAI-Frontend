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
