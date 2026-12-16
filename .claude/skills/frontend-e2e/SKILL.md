---
name: frontend-e2e
description: Verify frontend changes against the real local backend using the browser pane or Playwright. Use before reporting any frontend change as done.
---
1. Read `docs/RUNNING.md`; confirm `curl -s localhost:8000/health` is healthy (start stack if not).
2. Start the frontend dev server (`frontend/`, port 3000 so CORS passes).
3. In the browser pane (or `npx playwright test`) walk the journey touched by the change; use a throwaway signup account.
4. Check console errors and network 4xx/5xx; confirm trailing-slash URLs and Bearer header.
5. Report what was exercised and what wasn't (e.g. LLM steps stubbed).
