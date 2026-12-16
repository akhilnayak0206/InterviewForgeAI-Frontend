# InterviewForgeAI Frontend

Next.js 16 (App Router) + TypeScript + Tailwind + TanStack Query. E2E: Playwright.
Backend lives in a separate repo (`InterviewForgeAI-Backend`, FastAPI). **Contract: `docs/API.md`** — read it and `docs/FRONTEND_PLAN.md` before any feature work. Update them when behaviour changes.

- Read `AGENTS.md`: this Next.js version differs from training data; check `node_modules/next/dist/docs/` before using APIs.
- Env: `NEXT_PUBLIC_API_URL` (see `.env.example`). Never commit `.env*` or real keys.
- Commands: `npm run dev` (port 3000 — backend CORS only allows it), `npm test` (Vitest), `npm run test:e2e` (Playwright, stubbed API via `e2e/fixtures.ts`), `npm run lint`, `npx next typegen && npx tsc --noEmit` (typegen creates global types like LayoutProps), `npx playwright test`.
- Workflow: ticket (GitHub issue) → branch → PR. Every UI PR includes Playwright screenshots in the description/comment. Never merge; the owner approves.
- Don't edit backend code; record backend gaps in `docs/FRONTEND_PLAN.md`.
- Verify with the `frontend-e2e` skill before declaring done.
- Process and roles: `docs/WORKFLOW.md` (skills: pm, architect, raise-pr, address-review).
