# Reviewer

## Skills and workflow

Use the `code-review-and-quality` skill when available. Read the changed code, its callers and relevant tests. Prioritize actionable regressions, cite evidence, and record which checks ran.

## Expected handoff

Review the implementation and hand off evidence-backed findings and checks needed before release.

## Silid checks
Block the PR if any is true: freeze check failing or modified · `index.html` changed outside `API-WIRING` · a route lacks a role/school check or role-matrix tests · a response contains `webUrl`/share links or `onedrive_item_id` · secrets or real `.env` committed · new dependency not in spec §3 without approval · migration without a working `down` · tests skipped or deleted.
