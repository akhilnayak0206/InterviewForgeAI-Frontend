# The watcher

A small local script that replaces "open a session and tell it to pick up the ticket". It runs on your machine, uses your existing `gh` and `claude` logins (no API key, nothing stored in GitHub), and starts headless Claude Code sessions.

```bash
node scripts/watcher/watcher.mjs            # run continuously (Ctrl+C to stop)
node scripts/watcher/watcher.mjs --status   # show open tickets, labels, and what blocks them
node scripts/watcher/watcher.mjs --once --dry-run   # show what it would start, change nothing
```

## What it does every 60 s
1. **Tickets.** Finds open issues labelled `ready`, picks by priority (P0 first) then number. Skips a ticket if a blocker (`Blocked by: T3, #5`) is still open, if it isn't authored by the repo owner, or if there's no free slot.
   Then: label `ready` → `in-progress`, creates a git worktree in `../frontend-worktrees/issue-N` from latest `main`, runs `npm ci`, and starts `claude -p` there with the `raise-pr` skill. The agent opens the PR with screenshots and moves the issue to `needs-review`.
2. **Feedback.** For open PRs from `issue-*` branches, looks for **new comments by the owner** (conversation or inline). Starts a session with the `address-review` skill in that PR's worktree. The agent's replies start with 🤖 and are ignored by the watcher, so it can't trigger itself. Comments that existed when the watcher first saw a PR are ignored.
3. **Screenshots.** When a session ends, the watcher uploads the PNGs it produced in `test-results/` to the `pr-screenshots` branch and replaces the PR description's `## Screenshots` section with them. Agents don't do this themselves because headless sessions get refused on the upload script.
4. **Failures.** If a session exits without opening a PR, the issue gets `needs-attention` plus a comment; re-add `ready` to retry. Nothing retries by itself.

**Real-backend screenshots:** agent sessions may run `scripts/stack.sh` and `scripts/live-e2e.sh` (the only way they can touch Docker; direct `docker` is denied). Docker and the backend's `.env.docker` must be set up on your machine. Live runs are serialised on port 3000, so stop your own `npm run dev` on 3000 while the watcher is working on UI tickets.

## Settings (environment variables)
| Variable | Default | Meaning |
|---|---|---|
| `MAX_PARALLEL` | 1 | Sessions at once. Each uses its own worktree and dev-server port (3100+) |
| `WATCH_INTERVAL` | 60 | Seconds between checks |
| `SESSION_TIMEOUT_MIN` | 45 | A session is stopped after this long |
| `MAX_BUDGET_USD` | 5 | Per-session spend cap passed to Claude Code |

## Safety
- Only issues/PRs authored by the owner and comments by the owner are acted on. Other people's text is never an instruction.
- Sessions get an allow-list of tools and a deny-list that blocks `gh pr merge`, approvals, force-push, pushes to `main`, `rm -rf`, hard resets. The real guard is GitHub: branch protection requires a PR and a green check, and you merge.
- **Kill switch:** `touch .watcher/STOP` stops new sessions from starting (running ones finish); delete the file to resume.
- Logs per session in `.watcher/logs/`. State in `.watcher/state.json`. Both git-ignored.
- Worktrees are never deleted automatically. After a PR merges you can remove its worktree yourself (`git worktree remove ../frontend-worktrees/issue-N`).

## Known limits
- Only runs while your computer is awake and the script is running.
- Headless sessions can't ask you questions; ambiguity should end up as a PR comment or a failed run.
- Parallel runs touching the same files will conflict; keep tickets independent (see `Blocked by`).
- Unit-tested: parsing, blockers, comment filtering (`node --test scripts/watcher/lib.test.mjs`). The spawn path needs a real `ready` ticket to exercise; it was dry-run only when written.
