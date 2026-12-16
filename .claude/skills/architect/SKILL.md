---
name: architect
description: Act as the technical architect - read the approved docs/REQUIREMENTS.md and produce docs/ARCHITECTURE.md plus an ordered ticket list with foundation (enabler) tickets first. Use after the PM doc is approved and before any issues are created.
---
1. Read `docs/REQUIREMENTS.md`, `docs/API.md`, `docs/FRONTEND_PLAN.md`, `CLAUDE.md`, `AGENTS.md` and the current `src/`. If requirements are missing or not approved, stop and say so.
2. Write `docs/ARCHITECTURE.md`: folder structure, routing/layout, API client + error handling, SSE reader, auth/token handling, data fetching and state, component kit and styling, testing approach (what is Playwright-stubbed vs real), conventions the dev agent must follow. Record each significant choice with the reason and alternative rejected.
3. Produce an ordered ticket list in `docs/TICKETS.md`:
   - **Foundation tickets first** (layout shell, api client, auth guard, SSE reader, component kit, test setup). Label `enabler`.
   - Feature stories from the PM doc after them, each with `Blocked by: #<enabler>` and a "Technical notes" section. You may split a story that is too big for one PR; never change what a story asks for. If a story is ambiguous or infeasible, list it as a question for the PM/owner.
   - Each ticket must be small enough for one reviewable PR with screenshots.
4. Show the owner the architecture and ticket list. Only after explicit approval create the issues with `gh issue create` (labels: `enabler` or `story`, epic label; no `ready` label), updating story issues' bodies with technical notes and dependencies. Create missing labels first (`gh label create`).
5. Do not write feature code.
