---
name: raise-pr
description: Implement one GitHub issue end to end and open a PR with local test evidence and screenshots. Use when asked to work on / pick up a ticket or issue.
---
1. `gh issue view <n>`; read its acceptance criteria. Read `docs/API.md`. Stay in scope.
2. `git switch -c issue-<n>-<slug>` from latest `main`. Never commit to `main`.
3. Implement. Add/extend a Playwright spec in `e2e/` covering each acceptance criterion (stub LLM-dependent calls with `page.route`).
4. Run locally: `npm run lint`, `npx next typegen && npx tsc --noEmit`, `npm run build`, `npx playwright test`. Fix until green. If the backend is needed, see `docs/RUNNING.md`.
5. Take screenshots of each changed screen (Playwright `page.screenshot` into `test-results/`; keep it to the key states, desktop width).
6. `scripts/upload-screenshots.sh issue-<n> test-results/*.png` → paste the printed markdown into the PR body under "Screenshots".
7. `gh pr create` using `.github/pull_request_template.md` (`Closes #<n>`). Say honestly what was stubbed or not verified.
8. Never merge. The owner approves from the screenshots. Add label `needs-review` to the issue.
