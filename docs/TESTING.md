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
