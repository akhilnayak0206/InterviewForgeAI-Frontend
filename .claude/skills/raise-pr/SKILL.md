---
name: raise-pr
description: Implement one GitHub issue end to end and open a PR with local test evidence and screenshots. Use when asked to work on / pick up a ticket or issue.
---
1. `gh issue view <n>`; read its acceptance criteria. Read `docs/API.md`. Stay in scope.
2. Move the ticket: swap label `ready` → `in-progress` (`gh api -X PATCH repos/{owner}/{repo}/issues/<n> --input` with the full label list; `gh issue edit` can fail on a deprecated API).
3. `git switch -c issue-<n>-<slug>` from latest `main`. Never commit to `main`.
4. Implement. Add/extend a Playwright spec in `e2e/` covering each acceptance criterion (stub LLM-dependent calls with `page.route`).
5. Run the fast checks: `npm run lint`, `npx next typegen && npx tsc --noEmit`, `npm run build`, `npm test`, `npm run test:e2e` (stubbed backend). Fix until green.
6. **Screenshots come from the REAL backend, for every page and every step of every flow the ticket touches.**
   - Bring the stack up: `scripts/stack.sh up` (idempotent; reports if it cannot start). Never read or print the backend `.env*` files, never run `docker` directly.
   - Write or extend live specs in `e2e/live/*.spec.ts` using the `liveUser` fixture (real throwaway account) and `shot("step")` after each meaningful state: empty, filled, loading, success, and the error states you can trigger for real (wrong password, duplicate email, bad file). Use stubs only for states that cannot be produced for real, and say so in the PR.
   - Run `scripts/live-e2e.sh` (port 3000, one at a time). LLM flows are real: keep them short (interview `max_questions: 2`, one or two chat messages) and never loop.
   - Every page/flow in the ticket needs at least one screenshot; for flows, one per step in order. If the backend cannot start, say so in the PR and mark it draft.
7. Save the screenshots as PNGs in `test-results/`. **When the watcher started you, do not upload them: it uploads every new PNG after you finish and writes the PR's Screenshots section** (open the PR as ready, not draft). When working manually without the watcher, run `scripts/upload-screenshots.sh issue-<n> test-results/live-*.png` and paste the printed images under a "Screenshots" heading, one per page/flow step with a one-line caption.
8. `gh pr create` using `.github/pull_request_template.md` (`Closes #<n>`). Say honestly what was stubbed or not verified.
9. After the PR is open, swap `in-progress` → `needs-review` on the issue. The issue closes itself when the owner merges (`Closes #<n>`). If the PR is closed unmerged, put `ready` back.
10. Never merge. The owner approves from the screenshots.
