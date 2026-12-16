---
name: raise-pr
description: Implement one GitHub issue end to end and open a PR with local test evidence and screenshots. Use when asked to work on / pick up a ticket or issue.
---
1. `gh issue view <n>`; read its acceptance criteria. Read `docs/API.md`. Stay in scope.
2. Move the ticket: swap label `ready` → `in-progress` (`gh api -X PATCH repos/{owner}/{repo}/issues/<n> --input` with the full label list; `gh issue edit` can fail on a deprecated API).
3. `git switch -c issue-<n>-<slug>` from latest `main`. Never commit to `main`.
4. Implement. Add/extend a Playwright spec in `e2e/` covering each acceptance criterion (stub LLM-dependent calls with `page.route`).
5. Run locally: `npm run lint`, `npx next typegen && npx tsc --noEmit`, `npm run build`, `npx playwright test`. Fix until green. If the backend is needed, see `docs/RUNNING.md`.
6. Take screenshots of each changed screen (Playwright `page.screenshot` into `test-results/`; keep it to the key states, desktop width).
7. `scripts/upload-screenshots.sh issue-<n> test-results/*.png` → paste the printed markdown into the PR body under "Screenshots".
8. `gh pr create` using `.github/pull_request_template.md` (`Closes #<n>`). Say honestly what was stubbed or not verified.
9. After the PR is open, swap `in-progress` → `needs-review` on the issue. The issue closes itself when the owner merges (`Closes #<n>`). If the PR is closed unmerged, put `ready` back.
10. Never merge. The owner approves from the screenshots.
