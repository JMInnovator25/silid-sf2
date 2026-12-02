# Silid API reference

The deployed API uses HTTPS and the prefix `/api`. JSON errors have the shape `{"error":{"code":"invalid_login","message":"..."}}`. Error codes are lowercase. Protected routes require an opaque bearer token in the Authorization header. The browser keeps it in sessionStorage. Set CORS_ORIGIN to the exact Pages origin and APP_BASE_URL to the full HTTPS frontend base including its repository path.

## Identity and taxonomy

| Method and route | Request | Successful response |
|---|---|---|
| GET /schools | Public | 200 `{schools:[{id,name}]}`, ordered by name and ID |
| POST /auth/signup | Public JSON with fullName, email, password (12–256 characters), schoolId, consent:true and policyVersion | 202 `{"message":"Check your email for verification instructions."}` including duplicate registrations |
| POST /auth/verify | Public JSON with token from the email link | 204, empty body |
| POST /auth/login | Public JSON with email and password | 200 `{token}` |
| GET /me | Bearer | 200 `{id,name,schoolId,role}` |
| POST /auth/logout | Bearer | 204, empty body |
| GET /taxonomy | Bearer | 200 `{categories,subjects,grades,schools}`; each array contains id/name records |

Signup enforces the exact configured domain and the current policy version. Verification links expire in 24 hours and are consumed once. Successful signup, verification, login and logout are audited. Sessions expire after eight idle hours or seven days total.

| HTTP | Implemented codes |
|---|---|
| 400 | invalid_signup, invalid_school, invalid_domain, policy_changed, invalid_verification, invalid_login |
| 401 | invalid_credentials, unauthorized |
| 403 | account_unavailable, forbidden, origin_denied, preflight_denied |
| 404 / 405 | not_found / method_denied |
| 429 | rate_limited; Retry-After is the number of seconds until the window resets |
| 503 | signup_unavailable, verification_unavailable, login_unavailable, auth_unavailable |

PostgreSQL counts ten attempts per authentication route and normalized IP/email pair in a 15-minute window, including malformed requests. Verification obtains the email from the token digest; unrecognized tokens share the IP's unknown-email bucket. Deploy behind a trusted ingress that appends or overwrites the rightmost X-Forwarded-For address. Requests missing a valid address share an unknown-IP bucket.

## Administrator CLI

Build with `npm --prefix api run build`. Set DATABASE_URL for the trusted operator connection and SILID_ADMIN_TOKEN to the operator's current bearer token. Run `npm --prefix api run admin -- <command> [arguments]`.

| Command | Authority and effect |
|---|---|
| create-district-admin USER_ID | Promote a verified active teacher. The first district admin is bootstrapped by a trusted DB operator without a token when no district admin exists. Subsequent promotions require a district admin session. |
| create-school-admin USER_ID | District Admin promotes a verified active teacher in their current school. |
| deactivate-user USER_ID | District Admin can deactivate a teacher or School Admin. School Admin can deactivate a teacher currently in their school. |
| reassign-teacher USER_ID DESTINATION_SCHOOL_ID | District Admin, or School Admin of the teacher's current school, transfers the teacher to a listed school. |
| list-users | District Admin lists district users; School Admin lists their school. Returns identifiers, names, roles, status and school IDs. |

Administrator creation starts with a verified account. Mutations revoke the target's sessions and write an audit record in the same transaction. Keep database access restricted to trusted operators.

## Planned Sprint 1b routes

## 5. Files

### POST `/files` — Teacher, School Admin (own school) · audit `file.upload`
`multipart/form-data`: `file`, `title`, `description` (≤160), `category_id`, `subject`, `grade_level`, `quarter` (1–4, optional)
**201** `File` · 400 · 413 · 415 · 502 `storage_unavailable`
- Validates size, extension, MIME, signature, matching OOXML part.
- Same owner + school + normalized original filename → new version; previous version stops being current; open flag resolved.
- Returns only after OneDrive **and** DB both succeed. On DB failure the uploaded item is deleted.
- Client uses `XMLHttpRequest` for `upload.onprogress`.

### GET `/schools/:schoolId/files` — scoped · audit `file.list`
Query: `category_id, subject, grade_level, file_type, status, page, page_size`
**200** `{ items: File[], page, page_size, total }` — current versions only; `taken_down` excluded unless caller is District Admin. Teacher/School Admin asking for another school → 404.

### GET `/files/:id` — scoped · audit `file.detail`
**200** `File` (includes `flag` for owner and admins) · 404

### GET `/files/:id/preview` — scoped · audit `file.preview`
**200**
```json
{ "kind": "embed", "url": "https://…short-lived…", "expires_at": "…" }      // PDF, DOCX, PPTX
{ "kind": "xlsx_summary", "sheets": ["Q2","Tracker"], "rows": 142, "columns": 8,
  "header": ["Student No.","Subject","Q2 Grade"], "sample_rows": [["2026-0114","Science","88"]] }  // XLSX
```
404 · 410 `gone`

### GET `/files/:id/download` — scoped · audit `file.download`
**302** `Location: <short-lived Graph downloadUrl>` · 404 · 410
Since the browser navigates without the Authorization header, the client first calls `GET /files/:id/download?mode=url` → **200** `{ "url": "...", "expires_at": "..." }`, then opens the URL. (Both forms audit.)

### POST `/files/:id/flags` — District Admin · audit `file.flag`
`{ "reason": "Please align competency codes to MATATAG Q2." }` (10–500 chars) → **201** `{ "flag": { … } }` · 403 · 404 · 409 (already flagged)

### POST `/files/:id/take-down` — District Admin · audit `file.take_down` *(Sprint 1b stretch)*
`{ "reason": "..." }` → **200** `File` (status `taken_down`)

---

## 6. My Repository

### POST `/me/references` — any authenticated · audit `reference.add`
`{ "file_id": "uuid" }` → **201** `{ "id": "uuid", "file": File, "added_at": "…" }`; saving again → **200** with the existing reference.

### GET `/me/references` — *(v1.x, listed for completeness)*

---

## 7. Endpoint × role matrix (tests must cover every cell)

| Endpoint | Anon | Teacher | School Admin | District Admin |
|---|---|---|---|---|
| POST /auth/signup, /verify, /login | ✓ | ✓ | ✓ | ✓ |
| POST /auth/logout, GET /me | 401 | ✓ | ✓ | ✓ |
| GET /taxonomy | ✓ (schools only) | ✓ | ✓ | ✓ |
| POST /files | 401 | own school | own school | 403 (v1) |
| GET /schools/:id/files | 401 | own school / else 404 | own school / else 404 | all |
| GET /files/:id, /preview, /download | 401 | own school / else 404 | own school / else 404 | all |
| POST /files/:id/flags | 401 | 403 | 403 | ✓ |
| POST /me/references | 401 | ✓* | ✓* | ✓ |

\* Sprint 1 reads are school-scoped, so teachers save files from their own school; cross-school saving arrives with the district search page (v1.x).

## 8. Front-end mapping (`assets/js/api-client.js`)

| Screen / element | Calls | Render via |
|---|---|---|
| Sign Up form | `GET /taxonomy`, `POST /auth/signup` | `SilidUI.showToast` |
| Login form | `POST /auth/login`, then `GET /me` | `SilidUI.showScreen(role screen)` |
| Page load | `GET /me` if token in sessionStorage | `SilidUI.showScreen` |
| Upload modal `#upload-form` | `POST /files` (XHR) | `SilidUI.buildUploadedCard` → `teacherCardStack()` |
| Teacher dashboard cards + filters | `GET /schools/:id/files` | `SilidUI.buildUploadedCard`, `applyTeacherFilters` |
| Side panel | `GET /files/:id`, `/preview` | `SilidUI.openReaderFor` |
| Download buttons | `GET /files/:id/download?mode=url` | `window.open(url)` |
| + Add to My Repository | `POST /me/references` | `SilidUI.showToast` |
| Logout confirm | `POST /auth/logout` | clear `sessionStorage`, `showScreen('screen-welcome')` |

The design of `index.html` is frozen; see spec §10a.
