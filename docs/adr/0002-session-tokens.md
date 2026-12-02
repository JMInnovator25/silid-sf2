# ADR-0002 · Use revocable bearer sessions on the current hostnames

Accepted for v1 under section 7 of the Silid specification.

The Pages site and Azure API are on separate sites. Browser restrictions on cross-site cookies make a cookie-dependent login unreliable for this deployment. After successful login, issue an opaque token with at least 256 bits of cryptographically secure randomness. Persist only its SHA-256 digest alongside session timestamps and revocation state. Enforce an eight-hour idle timeout and an absolute lifetime of seven days. Logout revokes the session.

The client keeps the token in sessionStorage and sends it over HTTPS in the Authorization: Bearer header. On refresh, GET /api/me restores the current user. Clear the client token on logout or expiry. Allow CORS only from https://jminnovator25.github.io, including preflight for the Authorization header. Omit cookie credentials. Keep tokens out of logs and URLs. Scripts running in the page can read sessionStorage, so the frontend wiring must enforce the specified CSP and escape user content.

When a custom domain allows same-site hosting, migrate to Secure, HttpOnly cookies. Review SameSite and CSRF protection, remove browser token storage, retire bearer sessions and verify login, refresh and logout on the new hosts before completing the migration.
