# How this product is built (ticket-driven)

Roles are skills; the owner (human) is the CEO and approves at every gate.

| # | Stage | Who | Output | Owner gate |
|---|---|---|---|---|
| 1 | Requirements | `pm` skill | `docs/REQUIREMENTS.md` | approve doc |
| 2 | Architecture + ticket plan | `architect` skill | `docs/ARCHITECTURE.md`, `docs/TICKETS.md` | approve plan |
| 3 | Backlog | `pm`/`architect` | GitHub issues (no `ready` label) | label tickets `ready` in order |
| 4 | Build | `raise-pr` skill | branch + PR with screenshots, CI green | review screenshots |
| 5 | Review loop | `address-review` skill | fixes/redo pushed to same PR | comment, re-review |
| 6 | Ship | owner | squash/rebase merge (branch protection: PR + green `check`) | merge |

Automation: `docs/WATCHER.md` starts the build and review steps automatically.

Rules: foundation (`enabler`) tickets merge before feature tickets; one ticket = one PR; agents never merge; backend problems become issues in the backend repo; PRs state what was stubbed or unverified.
