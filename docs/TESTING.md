# Testing

## Foundation checks

- `frontend/client`: `npm run build` — passed.
- `frontend/demo-website`: `npm run build` — passed.
- Backend started with `MONGO_URI=mongodb://127.0.0.1:27017/marketpulse` — connected to the local MongoDB instance before listening.
- `GET /api/health` after startup — passed with HTTP 200 and `{ "status": "ok", "message": "MarketPulse server is running" }`.
- Three simultaneous calls to `connectDB()` — passed; all reused the same connected Mongoose connection.
- Starting with an empty `MONGO_URI` — logged a clear error and exited with status 1.
- `backend`: `npm audit` — 0 vulnerabilities after updating Mongoose to the fixed release.

## User model checks

- Model syntax and import/export — checked with Node.js.
- Schema fields, required flags, email options, password selection, role enum/default/index, `isActive` default, timestamps, and declared indexes — checked with Mongoose schema metadata.
- During the model-only checks, no user was inserted and no database insertion or authentication tests were performed.

## Password utility checks

- The utility imported successfully and returned a bcrypt hash for a temporary test value; the hash differed from the input and encoded 12 salt rounds.
- Comparing the matching test value returned `true`; comparing a different value returned `false`.
- Empty and non-string values were rejected by both functions where applicable.
- Test output did not include passwords or hashes. These utility checks did not exercise authentication or database behavior.

## Registration API checks

- `cd backend && npm test` — 3 tests passed against the isolated `marketpulse_test` database.
- Valid registration created a user with a bcrypt password hash; the response omitted the password and hash.
- A request including `role: "Admin"` still created a `Sales Representative` with the schema-default `isActive: true`.
- Duplicate email returned HTTP 409. Missing values, non-string values, invalid email, blank name/email, and a password shorter than 8 characters returned HTTP 400.
- Email whitespace and uppercase letters were normalized. Test records were deleted by the test cleanup hook. No other database was used or modified.

## Login API checks

- `cd backend && npm test` — 6 login tests passed; the full suite passed all 9 tests against `marketpulse_test`.
- Login fixture records were deleted by the cleanup hook. The tests did not connect to or modify any other database.
- Correct credentials returned a verifiable JWT containing the expected user ID and role. The default lifetime was one day, and a configured 15-minute lifetime was also verified.
- Incorrect password and unknown email returned the same HTTP 401 response. Inactive accounts returned 403; missing or invalid fields returned 400.
- Response checks confirmed that neither the password nor its stored hash was returned.
- Missing, placeholder, and low-variety JWT secrets returned a safe HTTP 500 response and produced a clear server-side configuration message.
- Test fixtures used generated credentials; test output did not print passwords, hashes, or the signing secret.

## Authentication middleware checks

- `cd backend && npm test` — all 14 backend tests passed, including the middleware tests, against `marketpulse_test`.
- A valid token continued to the test-only route; `req.user` contained exactly `id`, `name`, `email`, and `role`, with no password or hash.
- Missing and malformed Bearer headers, invalid tokens, expired tokens, deleted users, and inactive users returned HTTP 401.
- Middleware fixtures were removed by the cleanup hook. No production user database or other database was modified.
- `node --check` on the middleware and test file — passed. `git diff --check` — passed.

## Current-user endpoint checks

- `cd backend && TEST_MONGO_URI=mongodb://127.0.0.1:27017/marketpulse_test npm test` — all 17 backend tests passed against the isolated `marketpulse_test` database.
- `GET /api/auth/me` integration tests create and remove a uniquely named fixture in that database.
- Valid JWT returns HTTP 200 with exactly `id`, `name`, `email`, and `role`; missing and invalid bearer tokens return HTTP 401.
- A health endpoint check confirms this route-level middleware does not protect unrelated routes.
- `node --check` on the changed route and endpoint test — passed. `git diff --check` — passed.

## Role authorization middleware checks

- `authorizeRoles` unit tests do not connect to MongoDB; the User model schema supplies the allowed role enum.
- Checks cover Admin access, denial for Sales Manager, Sales Representative, and Marketing Manager on an Admin-only policy, explicit permission for Sales Manager, missing `req.user` returning HTTP 401, and invalid or empty configuration rejection.
- `cd backend && TEST_MONGO_URI=mongodb://127.0.0.1:27017/marketpulse_test npm test` — all 25 backend tests passed, including the eight RBAC unit tests.
- `node --check` on the middleware and test, and `git diff --check` — passed.

## Admin user read API checks

- `GET /api/users` and `GET /api/users/:id` integration tests use unique temporary records in the isolated `marketpulse_test` database and remove only those records during cleanup.
- Admin and Sales Manager authentication identities are in-memory test stubs; no Admin account is created in MongoDB.
- Coverage includes Admin list and detail access, response field allowlisting, missing and invalid tokens (401), non-Admin access (403), malformed ID (400), absent user (404), and an empty result (200 with an empty array). The empty-list test stubs the query without deleting database records.
- `cd backend && TEST_MONGO_URI=mongodb://127.0.0.1:27017/marketpulse_test npm test` — all 32 backend tests passed, including the existing registration suite.
- `node --check` on the new controller, route, app mount, and integration test, and `git diff --check` — passed.

## Development Admin seed checks

- Seed script unit tests inject a fake model, connection, and logger; they do not connect to MongoDB and cannot modify `marketpulse` or another database.
- Coverage verifies the development-only guard, missing configuration, normalized email, no changes for an existing account, hashed password creation, and connection cleanup after success or failure.
- `cd backend && TEST_MONGO_URI=mongodb://127.0.0.1:27017/marketpulse_test npm test` — all 37 backend tests passed, including five seed-script tests.
- `node --check` on the seed script and test, JSON parsing of `backend/package.json`, and `git diff --check` — passed.
- To create a local development Admin, add `NODE_ENV=development`, `ADMIN_NAME`, `ADMIN_EMAIL`, and `ADMIN_PASSWORD` to the existing root `.env` (do not replace the file); keep `MONGO_URI` pointed at the local `marketpulse` database.
- From `backend/`, run `npm run seed:admin`. The script is an explicit development-only action and is not run at server startup. It reports when the email already exists and leaves that account unchanged.
- After creation, log in through `POST /api/auth/login` with the configured email and password, then use the returned bearer token for Admin-only API requests.
- Never commit real seed credentials. `.env.example` contains placeholders only. The seed command itself is not run as part of tests.

## Admin user creation API checks

- Integration tests cover Admin creation, response field safety, stored password hashing, duplicate email, missing fields, invalid role, unauthenticated and non-Admin requests, and existing GET endpoints.
- Tests use only the isolated `marketpulse_test` database and clean up the unique user created by the successful creation test.
- `cd backend && TEST_MONGO_URI=mongodb://127.0.0.1:27017/marketpulse_test npm test` — all 42 backend tests passed.
- `node --check` on the updated controller, route, and test, JSON parsing of `backend/package.json`, and `git diff --check` — passed.

## Company creation and listing API checks

- Integration tests use unique temporary users and companies in the isolated `marketpulse_test` database and remove only those fixtures during cleanup.
- Coverage includes allowed creator roles, default intent score despite client input, required fields, enum and numeric validation, assigned-user references, role restrictions, all-role listing, empty results, and authentication.
- `cd backend && TEST_MONGO_URI=mongodb://127.0.0.1:27017/marketpulse_test npm test` — all 52 backend tests passed.
- `node --check` on the Company model, controller, route, app mount, and test, and `git diff --check` — passed.

## Company detail API checks

- Tests cover successful retrieval using the same response shape as company listing, all four authenticated roles, malformed ObjectId (400), missing company (404), and unauthenticated access (401).
- Tests use the isolated `marketpulse_test` database and remove the uniquely named company fixture during cleanup.
- `cd backend && TEST_MONGO_URI=mongodb://127.0.0.1:27017/marketpulse_test npm test` — all 56 backend tests passed.
- `node --check` on the updated controller, route, and test, and `git diff --check` — passed.

## Company update API checks

- Tests cover individual and multi-field updates, allowed and forbidden roles, authentication, malformed and missing company IDs, invalid enums and numeric values, active assignee validation, ignored `intentScore`, and preservation of unspecified fields.
- Tests use only the isolated `marketpulse_test` database and clean up the uniquely named company and user fixtures.
- `cd backend && TEST_MONGO_URI=mongodb://127.0.0.1:27017/marketpulse_test npm test` — all 67 backend tests passed.
- `node --check` on the updated controller, route, and test, and `git diff --check` — passed.

## Contact creation and listing API checks

- Tests cover Contact schema indexes, creation with normalized optional fields, company reference validation, role permissions, input validation, safe response fields, listing by every role, and empty results.
- Tests use only `marketpulse_test` and delete their uniquely named contacts and referenced company during cleanup.
- `cd backend && TEST_MONGO_URI=mongodb://127.0.0.1:27017/marketpulse_test npm test` — all 77 backend tests passed.
- `node --check` on the Contact model, controller, route, app mount, and test, and `git diff --check` — passed.

## Contact detail and update API checks

- Tests cover detail retrieval by all roles, invalid and missing IDs, unauthenticated access, single and multiple field updates, invalid values and company references, unexpected fields, preservation of omitted values, and update role permissions.
- Tests use only `marketpulse_test` and clean up their uniquely named contact and company fixtures.
- `cd backend && TEST_MONGO_URI=mongodb://127.0.0.1:27017/marketpulse_test npm test` — all 90 backend tests passed.
- `node --check` on the updated contact controller, route, and test, and `git diff --check` — passed.

## Contact delete API checks

- Tests cover successful deletion and database removal, invalid and missing IDs, unauthenticated requests, Marketing Manager denial, and deletion by Admin, Sales Manager, and Sales Representative.
- Integration tests use only `marketpulse_test`; temporary contacts are removed during cleanup.
- `cd backend && TEST_MONGO_URI=mongodb://127.0.0.1:27017/marketpulse_test npm test` — all 95 backend tests passed.
- `node --check` on the updated contact controller, route, and integration test, and `git diff --check` — passed.

## Lead create and list API checks

- Tests cover the Lead schema and indexes, required inputs, optional contact-company integrity, active user references, status/value/note validation, rejected server-managed fields, allowed and forbidden roles, authentication, listing, and empty results.
- Integration tests use only `marketpulse_test` and clean up the uniquely named lead, contact, and company fixtures.
- `cd backend && TEST_MONGO_URI=mongodb://127.0.0.1:27017/marketpulse_test npm test` — all 107 backend tests passed.
- `node --check` on the Lead model, controller, route, app mount, and integration test, and `git diff --check` — passed.

## Lead detail and update API checks

- Tests cover detail retrieval, invalid and missing lead IDs, individual and multi-field updates, reference validation, contact/company consistency, enum and numeric validation, protected-field rejection, and preservation of omitted fields.
- Tests cover authentication and access for Admin, Sales Manager, Sales Representative, and Marketing Manager, using only the isolated `marketpulse_test` database.
- `cd backend && TEST_MONGO_URI=mongodb://127.0.0.1:27017/marketpulse_test npm test` — all 119 backend tests passed.
- `node --check` on the Lead model, controller, route, app mount, and integration test, and `git diff --check` — passed.

## Lead notes API checks

- Tests cover note creation and append behavior, authenticated author assignment, rejection of client-supplied `addedBy`, text validation, lead ID errors, safe note retrieval, and empty notes.
- Tests cover missing and invalid authentication, Marketing Manager denial, and create/read access for Admin, Sales Manager, and Sales Representative.
- Tests use only the isolated `marketpulse_test` database.
- `cd backend && TEST_MONGO_URI=mongodb://127.0.0.1:27017/marketpulse_test npm test` — all 127 backend tests passed.
- `node --check` on the updated lead controller, route, app mount, and integration test, and `git diff --check` — passed.

## Lead delete API checks

- Tests cover successful deletion and removal of embedded notes, preservation of referenced Company and Contact documents, invalid and missing IDs, authentication, Marketing Manager denial, and deletion by all three allowed roles.
- Tests use only the isolated `marketpulse_test` database.
- `cd backend && TEST_MONGO_URI=mongodb://127.0.0.1:27017/marketpulse_test npm test` — all 132 backend tests passed.
- `node --check` on the updated lead controller, route, app mount, and integration test, and `git diff --check` — passed.

## Lead conversion API checks

- Tests cover successful and repeated conversion, Lost lead conflicts, server-generated `convertedAt`, client timestamp rejection, invalid and missing IDs, authentication, and access for Admin and sales roles.
- Tests verify the normal update endpoint rejects direct `Converted` status while other valid status updates continue to work. Tests use only `marketpulse_test`.
- `cd backend && TEST_MONGO_URI=mongodb://127.0.0.1:27017/marketpulse_test npm test` — all 140 backend tests passed.
- `node --check` on the updated lead controller, route, app mount, and integration test, and `git diff --check` — passed.

## Lead search, filtering, sorting, and pagination checks

- Tests cover case-insensitive partial title search, escaped regex input, no matches, status and combined filters, both directions for every allowed sort field, default sort/page size, custom pages, count metadata, empty results, and invalid query values.
- Existing role and authentication checks remain in place for the enhanced list endpoint. Tests use only `marketpulse_test`.
- `cd backend && TEST_MONGO_URI=mongodb://127.0.0.1:27017/marketpulse_test npm test` — all 147 backend tests passed.
- `node --check` on the updated lead controller, route, app mount, and integration test, and `git diff --check` — passed.

## Activity model checks

- In-memory Mongoose validation tests cover company, visitor, and combined identifiers; required and enum fields; the timestamp default; optional metadata and campaign reference; and requested indexes.
- Activity model tests do not connect to MongoDB. The full backend integration suite continues to use `marketpulse_test` only.
- `cd backend && TEST_MONGO_URI=mongodb://127.0.0.1:27017/marketpulse_test npm test` — all 158 backend tests passed.
- `node --check` on the Activity model and its test, and `git diff --check` — passed.

## Activity tracking API checks

- Integration tests cover public creation with visitor, company, or both identifiers; company reference errors; event and required string validation; metadata shape; rejected client-controlled fields; server timestamp generation; and separate documents per request.
- Tests confirm the ingestion endpoint works without authentication and a protected lead route still returns 401 without a token. API integration tests use only `marketpulse_test`.
- `cd backend && TEST_MONGO_URI=mongodb://127.0.0.1:27017/marketpulse_test npm test` — all 169 backend tests passed.
- `node --check` on the activity controller, route, app mount, and API test, and `git diff --check` — passed.

## Activity read API checks

- Tests cover list and detail reads, each filter, combined and date-range filters, timestamp ordering, default/custom pagination, totals, empty results, invalid input, and Company references.
- Authentication tests cover missing credentials, all four allowed roles, public POST ingestion, and continued protection of Lead routes.
- API integration tests use only `marketpulse_test`.
- `cd backend && TEST_MONGO_URI=mongodb://127.0.0.1:27017/marketpulse_test npm test` — all 182 backend tests passed.
- `node --check` on the activity controller, route, app mount, and API integration test, and `git diff --check` — passed.

## Intent scoring service checks

- Tests cover each event weight, combined and repeated events, per-event counts and points, the 100-point cap, no activities, persisted Company score, invalid/missing Company, repeatability, and visitor-only event exclusion.
- Intent levels are tested at 39, 40, 69, and 70. Tests use the isolated `marketpulse_test` database.
- `cd backend && TEST_MONGO_URI=mongodb://127.0.0.1:27017/marketpulse_test npm test` — all 190 backend tests passed.
- `node --check` on the service and integration test, and `git diff --check` — passed.

## Activity intent scoring integration checks

- Tests cover score updates from company-linked ingestion, accumulation across event types, the 100-point cap, and visitor-only ingestion that skips scoring.
- A simulated scoring failure verifies the endpoint returns HTTP 500 with a clear partial-failure message and safe Activity details, while the saved Activity remains in MongoDB.
- Existing public creation validation, authenticated Activity reads, and protected Lead routes remain covered. Tests use only `marketpulse_test`.
- `cd backend && TEST_MONGO_URI=mongodb://127.0.0.1:27017/marketpulse_test npm test` — all 194 backend tests passed.
- `node --check` on the Activity controller and API integration test, and `git diff --check` — passed.

## Demo website activity tracking checks

- The demo website uses Node's built-in test runner; no additional test framework dependency is needed.
- Tests cover visitor and session ID persistence/reuse, request URL and JSON payload, network and HTTP failures, and storage-unavailable fallbacks.
- Run with `cd frontend/demo-website && npm test`; build with `npm run build`.

## Demo website activity tracking integration checks

- Node tests verify the existing homepage emits `HOMEPAGE_VISIT` once when its page effect is repeated, and that a stored visitor returning in a new tab session emits one `REPEATED_VISIT` even when tracking is invoked more than once.
- Tests also confirm tracking request failures do not throw into page behavior. The starter site has no product/pricing pages, brochure download, or contact form, so there are no integration tests for those absent interactions.
- `cd frontend/demo-website && npm test` — all 10 tests passed.
- `cd frontend/demo-website && npm run build` and repository `git diff --check` — passed.

## CRM authentication checks

- Node's built-in test runner covers login field validation, the existing login and current-user request contracts, Bearer token use, sessionStorage save/restore/clear, expired-token handling, retryable network failure, and protected/login route decisions.
- Run with `cd frontend/client && npm test`; build with `npm run build`.
- `cd frontend/client && npm test` — all 9 tests passed.
- `cd frontend/client && npm run build` — passed.
- `cd frontend/client && npm run lint` — passed after separating the auth hook and provider for React Fast Refresh compatibility.
- Vite proxy tests cover the local port 5001 default and custom/blank `VITE_API_PROXY_TARGET` values; `npm test` now runs all 12 client tests.

## CRM Companies page checks

- Node tests cover intent-level boundaries at 0, 39, 40, 69, 70, and 100; the backend-provided score display; missing score fallback to zero; authenticated `/api/companies` service usage; empty responses; malformed responses; and propagated API errors including 401.
- Route access tests verify that `/companies` redirects when unauthenticated and is available after authentication. Existing login, session restoration, token expiry, and logout tests remain in the same suite.
- `cd frontend/client && npm test` — all 17 tests passed.
- `cd frontend/client && npm run build`, `npm run lint`, and repository `git diff --check` — passed.

## CRM Company details and activity timeline checks

- Tests cover the protected dynamic Company route, detail-service ID handling and `{ company }` mapping, and Activity requests using the selected `companyId` with the backend's page/limit parameters.
- Tests cover empty timeline results, service errors including 401/404, malformed responses, readable event labels, and preservation of the backend's newest-first ordering. Existing login and Companies route/list-service tests remain included.
- `cd frontend/client && npm test` — all 23 tests passed.
- `cd frontend/client && npm run build`, `npm run lint`, and repository `git diff --check` — passed.

## CRM dashboard overview

Run `cd frontend/client && npm test` to execute `tests/dashboardService.test.js`. The tests cover intent bucket boundaries and high-intent totals, all-company summaries, Lead pagination totals, empty responses, independent API failures, recent activity responses, and separation of visitor-only events from company-linked events. Build the CRM with `cd frontend/client && npm run build`.

## Dashboard and Companies visual refinement

No business logic or API behavior changed in this presentation task. Run `cd frontend/client && npm test`, `npm run build`, and `npm run lint` to verify the existing data and auth flows still pass alongside the updated UI build.

## Company Details visual refinement

The Company Details update is presentation-only and retains existing Company and company-filtered Activity service behavior. Verify with `cd frontend/client && npm test`, `npm run build`, and `npm run lint`; no additional test framework or DOM dependency was added.

## CRM Contacts page

`cd frontend/client && npm test` includes `tests/contactService.test.js` for contact field validation, normalized request payloads, existing list/create/update/delete endpoint use, empty and malformed list responses, and ID encoding. Authentication route tests also verify that `/contacts` remains protected. Run `npm run build` and `npm run lint` from `frontend/client` for the full frontend checks.

## CRM Leads page

`cd frontend/client && npm test` includes `tests/leadService.test.js`, which verifies role access, required/value validation, payload shaping and conversion protection, server query parameters and pagination metadata, reference endpoint usage, and existing create/update/delete/note/convert API paths. The authentication tests cover the protected `/leads` route. Run `npm run build` and `npm run lint` from `frontend/client` for full frontend verification.

## Campaign backend

Run `cd backend && TEST_MONGO_URI=mongodb://127.0.0.1:27017/marketpulse_test npm test`. The Campaign suite checks schema enums/defaults/date ordering, CampaignAccount pair uniqueness, CRUD response shapes, authentication and role permissions, assignment validation and duplicate prevention, and campaign deletion cleanup while verifying referenced Company, Lead, and Activity records remain. The suite refuses to start if `TEST_MONGO_URI` names a database other than `marketpulse_test`.

## Notifications

The backend `notifications.test.js` suite uses only `marketpulse_test` and covers schema validation, handshake JWT acceptance/rejection and server-selected room identity, recipient-scoped history/read operations, unread counts, Lead assignment/reassignment notifications, and duplicate avoidance. CRM `notificationService.test.js` covers current-user API paths, payload handling, and duplicate socket event merging. At Task 20 verification, the complete backend suite passed 208 tests and the complete CRM suite passed 54 tests. Run them with `cd backend && TEST_MONGO_URI=mongodb://127.0.0.1:27017/marketpulse_test npm test` and `cd frontend/client && npm test`.

## Campaign frontend

`cd frontend/client && npm test` includes `tests/campaignService.test.js`, covering the documented campaign endpoints and response shapes, company-choice loading, validation and UTC date payloads, role-based read/write controls, and assignment/removal requests. Run `npm run build` and `npm run lint` from `frontend/client` for the complete frontend checks.
