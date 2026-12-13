# Implementation log

## Foundation

- Added two independent React/Vite JavaScript applications.
- Added an Express backend with a MongoDB connection helper and a database-independent health endpoint.
- Added root project documentation, environment placeholders, and ignore rules.

## MongoDB startup connection

- Added `backend/src/config/db.js`, using `MONGO_URI` and caching the in-flight connection promise to avoid duplicate connections.
- Updated backend startup to connect to MongoDB before opening the HTTP listener; connection failures log an error and exit with status 1.
- Updated `.env.example` to use `MONGO_URI`.

## User model

- Added `backend/src/models/User.js` with the requested user fields, role enum, defaults, timestamps, and email/role indexes.
- The model does not implement password hashing, authentication, or user creation.

## Password utility

- Installed `bcryptjs` as a backend dependency.
- Added async `hashPassword` and `comparePassword` helpers in `backend/src/utils/password.js`.
- Passwords are hashed with 12 salt rounds; comparison uses bcryptjs without reversing or decrypting the hash.

## Public user registration

- Added `POST /api/auth/register`, with input and email validation, duplicate-email handling, and a safe response containing only public user details.
- Registration reuses `hashPassword`, always assigns `Sales Representative`, and relies on the schema default for `isActive`.
- Added focused Node.js integration tests that use the isolated `marketpulse_test` database and remove test records after the run.

## User login with JWT

- Installed `jsonwebtoken` in the backend and added `POST /api/auth/login` to the existing auth controller and route.
- Login loads the hidden password hash explicitly, compares it with `comparePassword`, rejects inactive users, and returns a signed token with the user ID and role plus safe user details.
- JWT signing reads `JWT_SECRET` and `JWT_EXPIRES_IN` from the environment, defaults expiration to one day, and rejects missing, short, placeholder, or low-variety secrets.
- Added focused login integration tests using only the isolated `marketpulse_test` database; test records are removed after the run.

## JWT authentication middleware

- Added `backend/src/middleware/authMiddleware.js` to validate Bearer tokens, verify JWTs, look up the current active user, and attach only safe user fields to the request.
- Extracted the existing JWT configuration check into `backend/src/utils/jwtConfig.js` so login and token verification use the same secret policy; login responses and behavior are unchanged.
- Added middleware tests using a test-only protected route; the middleware is also used by `GET /api/auth/me` below.

## Current-user endpoint

- Added `GET /api/auth/me`, protected by the existing JWT middleware on this route only.
- The response exposes only `id`, `name`, `email`, and `role` from `req.user`; password fields are never returned.
- Added integration coverage for valid and invalid/missing tokens and route scoping, using only `marketpulse_test`.

## Role-based authorization middleware

- Added reusable `authorizeRoles(...allowedRoles)` middleware. It expects `req.user` from the existing authentication middleware and checks the current role against the configured allow list.
- Allowed roles are validated against the User model's role enum when the middleware is configured. Missing users receive HTTP 401, disallowed roles receive HTTP 403, and allowed roles continue.
- Added unit tests for the four defined roles, an explicitly allowed non-Admin role, missing authentication, and invalid/empty role configuration. These tests do not connect to MongoDB.

## Admin user read APIs

- Added `GET /api/users` and `GET /api/users/:id`, each protected by the existing authentication middleware followed by `authorizeRoles('Admin')`.
- Added user list and detail controller handlers with explicit safe-field projections and response mapping; the ID handler validates ObjectIds and returns 400 or 404 for invalid or missing users.
- Mounted the users router at `/api/users`. No write endpoints or User schema changes were added.
- Added integration tests for Admin access, safe output, authentication and role failures, invalid and missing IDs, and an empty-list response. Database fixtures are unique and cleaned up; the empty-list case stubs only the query and does not delete records.

## Development Admin seed script

- Added an explicit `backend/src/scripts/seedAdmin.js` command, guarded by `NODE_ENV=development`, to create one active Admin from local environment variables.
- The script normalizes the name and email, checks for an existing email without changing existing accounts, hashes new passwords with the existing password utility, and closes MongoDB in a `finally` block.
- Added placeholder-only `ADMIN_NAME`, `ADMIN_EMAIL`, and `ADMIN_PASSWORD` entries to `.env.example`, plus the `npm run seed:admin` convenience command.
- Added unit tests with injected model and connection functions; they do not access MongoDB or the local `marketpulse` database.

## Admin user creation API

- Added `POST /api/users` after the existing authentication and Admin authorization middleware.
- Validates required fields, email format, password length, and role against the User model enum; normalizes name and email using the existing registration conventions.
- Checks for duplicate emails, hashes passwords with the existing utility, creates active accounts, and returns only safe user fields.
- Added integration tests for successful creation, password hashing and response safety, validation, duplicates, authorization, and continued GET behavior.

## Company creation and listing APIs

- Added the Company Mongoose model with the approved fields, enums, numeric bounds, timestamps, and indexes; company names are not unique.
- Added `POST /api/companies` for Admin, Sales Manager, and Sales Representative, validating input and active assignee references while setting `intentScore` to zero.
- Added `GET /api/companies` for all authenticated roles and mounted the routes at `/api/companies`.
- Added isolated-database tests for schema-backed creation, defaults, validation, assignees, role access, listing, and empty results.
