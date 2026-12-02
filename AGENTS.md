# AGENTS.md — Silid (Project Likha)

Read this before any change. It applies to every AI coding agent working in this repo (Codex, Claude, others).

1. **Source of truth:** `docs/SILID-SPEC.md`. Supporting docs: PRD, Architecture, API, Deployment in `docs/`. If they disagree, the spec wins. Update the spec in the same PR when a decision changes.
2. **Default role:** Backend Engineer (`.ai/backend-engineer.md`). Role index: `.ai/README.md`.
3. **Frontend design freeze (highest priority, spec §10a):** in `index.html`, edit only inside the `API-WIRING` marker blocks. All wiring goes in `assets/js/api-client.js` using `window.SilidUI`. Never change markup, classes, CSS, copy or the inline script. Never edit, skip or weaken `scripts/check-frontend-freeze.mjs`. Need a UI hook? Stop and ask JM.
4. **Workflow:** one task (from `tasks/todo.md`) per branch and PR. Tests must pass. Never push to `main`. PR description: spec section, how to verify, anything deferred.
5. **Ask JM first:** new dependencies beyond spec §3, schema changes after migration 001, OneDrive folder layout, hosting or session changes.
6. **Never:** commit secrets or a real `.env`; store file bytes outside OneDrive; return OneDrive `webUrl`/share links; show one school's files to another school's users; log passwords, tokens or full emails.
7. **Commands:** `npm --prefix api ci` · `npm --prefix api run lint` · `npm --prefix api test` · `node scripts/check-frontend-freeze.mjs origin/main`.
