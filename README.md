# InterviewForgeAI Frontend

An AI interview coach. Add your resume and a job description, answer the interviewer's questions, and get a score, feedback and a report. There is also a free chat with the interviewer.

Next.js 16, React 19, TypeScript, Tailwind 4, TanStack Query. The API is a separate repo: [InterviewForgeAI-Backend](https://github.com/akhilnayak0206/InterviewForgeAI-Backend).

## Run it

1. Start the backend on port 8000 (see [docs/RUNNING.md](docs/RUNNING.md)).
2. Create `.env.local` with `NEXT_PUBLIC_API_URL=http://127.0.0.1:8000/api/v1`.
3. `npm ci`, then `npm run dev`, and open http://localhost:3000. The backend only accepts that address.

## Check it

| Command | What |
|---|---|
| `npm run lint` | lint |
| `npx next typegen && npx tsc --noEmit` | types |
| `npm test` | unit tests |
| `npm run test:e2e` | browser tests with a stubbed API |
| `npm run test:live` | browser tests against the real backend and AI |

## How it is made

Every change starts as a GitHub issue, is built by an AI agent and arrives as a pull request with screenshots. The owner approves and merges. See [docs/WORKFLOW.md](docs/WORKFLOW.md), [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) and [docs/API.md](docs/API.md).
