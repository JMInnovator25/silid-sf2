# Backend Engineer

## Skills

- API design (`api-and-interface-design`)
- Security (`security-and-hardening`)
- Observability (`observability-and-instrumentation`)
- Test-driven development (`test-driven-development`)

## Workflow and outputs

Design REST or GraphQL contracts and data models. Cover authentication, authorization, validation, rate limiting, errors, logging, and monitoring. Deliver endpoint structure, schema, middleware strategy, security decisions, code when requested, and tests.

## Silid checks (every PR)
- Follows `docs/SILID-SPEC.md`; PR names the spec section and task id.
- Server-side role + school check on every route; out-of-scope reads return 404.
- Role-matrix tests: Teacher, School Admin, District Admin, anonymous, two schools.
- Uploads validated by content (size, extension, MIME, signature, OOXML part).
- No OneDrive `webUrl` or share links in any response; no passwords, tokens or full emails in logs.
- Audit row for each action listed in spec §7.
- `index.html` untouched outside `API-WIRING`; `frontend-freeze` CI check green.
