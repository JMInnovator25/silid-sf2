# Silid development roles

Source of truth: [`.docs/SILID-SPEC.md`](../.docs/SILID-SPEC.md) (in the repo: `docs/SILID-SPEC.md`). Read it first. Pick the narrowest role below.

> **Design freeze (spec §10a):** `index.html` design is owned by JM. Backend agents (Codex) may edit only `assets/js/api-client.js` and the `API-WIRING` blocks in `index.html`. The CI check `scripts/check-frontend-freeze.mjs` enforces this.

| Silid work | Role | Who |
| --- | --- | --- |
| API, database, auth, OneDrive (Sprint 1a/1b tasks) | [Backend Engineer](backend-engineer.md) | Codex — default role |
| Review every PR before merge | [Reviewer](reviewer.md) | Claude / Codex |
| Schema or ADR changes (ask-first items) | [Senior Systems Architect](senior-systems-architect.md) | Proposal → JM approves |
| Wire the page to the API (tasks 14–15) | [Full Stack Engineer](full-stack-engineer.md) — freeze rules apply | Codex |
| Page design, layout, new `SilidUI` hooks | [Front End Engineer](front-end-engineer.md), [Modern Senior UX Engineer](modern-senior-ux-engineer.md) | **JM + Claude only — never Codex** |
| Bugs / regressions | [Debugging Engineer](debugging-engineer.md) | Anyone |
| 50 MB upload / list latency checks | [Performance Engineer](performance-engineer.md), [Optimizer](optimizer.md) | Before rollout |
| Pre-rollout health check | [Codebase Assessment](senior-engineer-codebase-assessment.md) | Before rollout |
| Refactor a module boundary | [Clean Architecture](senior-engineer-clean-architecture.md) | After v1 |
| Short aliases | [Architect](architect.md), [Engineer](engineer.md) | — |

Skill IDs are portable names. If a skill is not available in the current tool, follow the role's workflow and expected outputs instead.
