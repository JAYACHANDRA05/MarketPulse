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
