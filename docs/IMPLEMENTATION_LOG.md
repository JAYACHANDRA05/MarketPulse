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

## Company detail API

- Added `GET /api/companies/:id` for all four authenticated roles, using the existing authentication and role authorization middleware.
- Validates the MongoDB ObjectId before querying and reuses the safe company projection and response mapper used by company listing.
- Returns 400 for invalid IDs, 404 for missing companies, and 200 with the existing company response shape when found.
- Added coverage for all-role access, invalid and missing IDs, unauthenticated access, and safe response fields.

## Company update API

- Added `PUT /api/companies/:id` for Admin, Sales Manager, and Sales Representative using the existing authentication and authorization middleware.
- Validates the ID and supplied fields, checks assigned users, and builds a strict `$set` update from supported fields only with Mongoose update validators enabled.
- Preserves fields not included in the request, merges partial location updates with the stored city/country, and never applies client-supplied `intentScore`.
- Added tests for individual and multi-field updates, authorization, validation, assignment references, ID errors, and preservation of unspecified fields.

## Contact model and create/list APIs

- Added the Contact model with the approved contact fields, Company reference, timestamps, and company, email, and compound name indexes. Email is indexed without a uniqueness constraint.
- Added `POST /api/contacts` for Admin, Sales Manager, and Sales Representative, validating the company reference and optional contact values while writing only approved fields.
- Added `GET /api/contacts` for all four authenticated roles, returning safe contact details and `companyId`.
- Mounted the contact router at `/api/contacts` and added isolated-database tests for creation, validation, reference checks, role access, listing, and empty results.

## Contact detail and update APIs

- Added `GET /api/contacts/:id` for all four authenticated roles, reusing the contact projection and safe response mapper.
- Added `PUT /api/contacts/:id` for Admin and sales roles; Marketing Managers are denied by route authorization.
- Updates validate the ID and supplied fields, verify any new company reference, reject unexpected fields, and use an allowlisted `$set` with Mongoose validators enabled.
- Added isolated-database tests for detail/update statuses, roles, single and multi-field updates, reference validation, and preservation of omitted fields.

## Contact delete API

- Added `DELETE /api/contacts/:id` for Admin and sales roles, using the existing authentication middleware followed by role authorization.
- Validates the contact ObjectId, deletes via the Contact model, and returns safe success, not-found, and error messages.
- Added isolated `marketpulse_test` coverage for deletion, missing and invalid IDs, authentication, and allowed/forbidden roles.

## Lead model and create/list APIs

- Added the Lead schema with approved fields, status default and enum, note subdocuments, timestamps, references, and requested indexes.
- Added `POST /api/leads` for Admin and sales roles with strict input allowlisting and checks for company, contact-company relationship, and active assigned/note users.
- Added `GET /api/leads` for Admin and sales roles, returning safe lead fields and reference IDs.
- Added tests guarded to use `marketpulse_test` for schema, validation, reference integrity, role access, list results, and empty results.
- Client supplied `convertedAt` and `campaignId` are rejected; these fields remain available in the model for future server-side conversion and campaign attribution workflows.

## Lead detail and update APIs

- Added `GET /api/leads/:id` for Admin and sales roles, with ObjectId validation and the same safe response mapper used by lead listing.
- Added `PUT /api/leads/:id` for Admin and sales roles, with an allowlist for title, references, status, and estimated value.
- Validates referenced company, contact, and active assignee; enforces the contact/company relationship when either reference changes.
- Rejects changes to notes, conversion time, campaign attribution, and other unsupported fields; uses Mongoose update validators and preserves omitted fields.
- Added isolated-database tests for retrieval, field updates, reference errors, lifecycle field protection, authentication, and role permissions.

## Lead notes APIs

- Added `POST /api/leads/:id/notes` and `GET /api/leads/:id/notes` for Admin and sales roles.
- Appending notes uses an atomic `$push`; note author and timestamp are assigned by the server, and client-supplied `addedBy` or other unsupported fields are rejected.
- Note responses include only text, author ID, and creation time; missing leads and malformed IDs use the existing 404/400 response conventions.
- Added isolated-database tests for appending, retrieval, validation, author assignment, empty notes, authentication, and role access.

## Lead delete API

- Added `DELETE /api/leads/:id` for Admin and sales roles using the existing authentication and role authorization middleware.
- Validates the lead ID and returns the established 400, 404, and 200 response shapes.
- Deletion removes the Lead document and its embedded notes only; referenced Company, Contact, User, and Campaign documents remain untouched.
- Added isolated `marketpulse_test` coverage for deletion, related-record preservation, invalid and missing IDs, authentication, and role permissions.

## Lead conversion API

- Added `POST /api/leads/:id/convert` for Admin and sales roles, atomically setting `status` to `Converted` and generating `convertedAt` on the server.
- Rejects repeat conversions and Lost leads with HTTP 409; malformed and missing IDs return HTTP 400 and 404.
- Protected the regular Lead update API from direct conversion while preserving other supported status updates.
- Added isolated tests for conversion state, server timestamp, role access, conflict cases, authentication, and PUT protection.

## Lead search, filtering, sorting, and pagination

- Enhanced `GET /api/leads` with escaped, case-insensitive title search and status filtering.
- Added an allowlist of sort fields and validated order, page, and page-size values with a maximum limit of 100.
- Uses Mongoose sort, skip, and limit plus `countDocuments` with the same filter; responses include matching total and pagination metadata.
- Added isolated-database tests for search, filters, every supported sort direction, defaults, custom pagination, validation errors, and existing role access.

## Activity model

- Added the Activity Mongoose model with the approved event fields, event enum, optional Company/Campaign references, metadata, and timestamp default.
- Added document validation requiring at least one of companyId or visitorId and indexes for companyId, visitorId, eventType, timestamp, and sessionId.
- Added model validation and index tests that run in memory without connecting to a database; no Activity API was added.

## Activity tracking API

- Added public `POST /api/activities` and mounted it without authentication or role authorization so anonymous demo visitors can submit events.
- Validates the company reference, event type, required text, identifier requirement, metadata object, and request field allowlist.
- Server creates one Activity per request and supplies its timestamp from the model default; clients cannot set timestamp, campaignId, or `_id`.
- Added isolated-database integration tests for successful variants, validation failures, independent records, and unchanged authentication on protected routes.

## Activity read APIs

- Added authenticated `GET /api/activities` and `GET /api/activities/:id` for all four existing User roles; public `POST /api/activities` remains unchanged.
- List filters validate company existence, event type, identifiers, and date ranges; results sort newest first and use bounded pagination with matching `countDocuments` filters.
- Detail reads validate ObjectIds and return safe activity fields with 400/404 handling.
- Added isolated integration tests for filters, dates, pagination, detail reads, all-role access, missing authentication, and public POST/protected Lead behavior.

## Intent scoring service

- Added a reusable service that validates a Company ID, loads company-linked Activities, applies the six specified weights, caps the score at 100, and updates `Company.intentScore`.
- Returns the company ID, score, Low/Medium/High intent level, and per-event count/point breakdown; visitor-only events are excluded.
- Added `marketpulse_test` integration coverage for every weight, combined and repeated events, cap, zero activity, level thresholds, persisted score, invalid/missing companies, and repeatability.
- Integrated the service after public Activity creation saves a company-linked event; visitor-only ingestion remains independent of Company scoring.
- Successful company-linked responses include the recalculated intent score, level, and activity breakdown. If recalculation fails, the API returns 500 with a clear message and the safe saved Activity so the event is not hidden or deleted.
- Added integration coverage for score updates, accumulation and cap, visitor-only behavior, scoring failure persistence, existing validation, public access, and protected read routes.

## Demo website activity tracking utility

- Added a reusable browser utility that creates and stores a visitor ID in localStorage and a tab session ID in sessionStorage, with in-memory fallbacks when storage is unavailable.
- Added `recordActivity` to POST visitor/session IDs, event type, page, and optional metadata to the public Activity API using the configured Vite base URL or the local development default.
- Network errors and unsuccessful HTTP responses return safe failure results instead of throwing. The utility is not yet connected to React pages.
- Added Node's built-in test runner to the demo app without installing dependencies, plus an example Vite API URL setting.

## Demo website activity tracking integration

- Connected `HOMEPAGE_VISIT` to the existing homepage mount using the reusable tracking utility; no routing or page UI was added.
- Added returning-visitor detection by comparing the existing localStorage visitor ID with the visitor ID recorded for the current sessionStorage tab session. `REPEATED_VISIT` is sent once per returning visitor per tab session, not on every refresh or navigation.
- Deduplicated same-page view events in the app runtime to handle React StrictMode's repeated effect setup and rerenders.
- The existing demo site has no product/pricing pages, brochure download, or contact form. No corresponding events or fake UI were added.
- Added Node `node:test` integration coverage for homepage event type, page-view deduplication, repeat detection, repeat deduplication, and tracking failure isolation.

## CRM authentication foundation

- Replaced the CRM starter screen with a login page that validates email/password input and calls the existing `POST /api/auth/login` endpoint, then displays a protected dashboard shell.
- Added an AuthProvider, reusable Bearer-token API client, and sessionStorage token helpers. Tokens are restored and verified through the existing `GET /api/auth/me`; a 401 clears the session, and logout removes the token.
- Added `/login` and `/dashboard` route protection using the browser History API, without a new routing dependency. The Vite development server proxies `/api` to the local backend.
- Added Node built-in tests for login validation/request handling, current-user token use, token persistence/logout, session restoration/expiry, and route access decisions.
- Configured the Vite development proxy for `/api` through `VITE_API_PROXY_TARGET`, defaulting to the verified local `http://localhost:5001`, and documented the optional API base URL; no backend CORS or authentication behavior was changed.

## CRM Companies page

- Added the protected `/companies` route and sidebar navigation using the existing authentication state and browser History API routing.
- Loads the backend `{ companies: [...] }` response from `GET /api/companies` through the shared authenticated request helper; unauthorized responses continue through the existing session-clearing behavior.
- Displays company name, website, industry, location, size, status, employee count, annual revenue, backend-provided intent score, and its Low/Medium/High label. Missing scores use the schema's default of zero; no score is edited or recalculated in React.
- Added loading, empty, retryable error, and responsive table states. No search or pagination was added because the backend list endpoint does not support them.

## CRM Company details and activity timeline

- Added the protected dynamic route `/companies/:companyId`; selecting a company name in the Companies list opens its details, and a back control returns to the list.
- Loads Company details from `GET /api/companies/:id` through the shared Bearer-token request helper and displays backend fields, intent score, and its display-only level.
- Loads the Activity timeline from `GET /api/activities?companyId=...&page=...&limit=20`. The backend validates the Company filter, excludes unassociated visitor-only events, sorts by newest timestamp first, and returns pagination metadata.
- Displays readable event labels, page, timestamp, and expandable metadata. Company and Activity requests have independent loading/error states; timeline failures do not replace successfully loaded Company details.
- Added service and route tests for company IDs, detail responses, activity filtering/pagination, empty results, missing records, errors, event labels, and authentication guards.

## Task 16D — CRM dashboard overview

Replaced the protected CRM `/dashboard` placeholder with a data-backed overview. The page loads the existing protected Company, Contact, Lead, and Activity list APIs in parallel through the shared authenticated request helper. Company totals and intent distribution are derived from the full unpaginated Company response; Contact totals use the unpaginated Contact list; Lead totals use `pagination.total` from a one-record page request; recent Activity entries use the Activity API's timestamp-descending first page. Each section handles failures independently, so a role-restricted Lead request does not hide other dashboard data. Visitor-only events are labeled as such and are not attributed to a Company.

## CRM design system foundation — Task 1

- Added shared CSS variables for the approved B2B palette, semantic intent/status colors, focus treatment, spacing, control/card radii, and subtle shadow.
- Applied the shared tokens to existing CRM styles and global defaults for typography, app background, box sizing, and visible keyboard focus.
- Simplified the login surface to a flat light background and restrained white card, with a solid blue brand mark, consistent 40px controls, lighter borders, and no button lift effect.
- Refined the shared sidebar spacing and active navigation color while preserving the existing routes, auth context, responsive sidebar behavior, and logout action.
- Dashboard, Companies, and Company Details layouts remain unchanged in this task; their existing colors now reference shared tokens where appropriate.

## CRM Dashboard and Companies visual refinement — Task 2

- Updated dashboard KPI sizing and alignment, intent bands now show score ranges and company counts, and recent activity rows have clearer event, company/visitor, page, and timestamp hierarchy.
- Refined the Companies table typography, row/column spacing, link emphasis, shared status/intent badge dimensions, and page-specific loading/error/empty states using the established design tokens.
- Kept the table inside a horizontally scrollable, keyboard-focusable region for narrow screens.
- Changes are presentation-only: API requests, dashboard calculations, company data, navigation, and retry behavior remain unchanged.

## CRM Company Details visual refinement — Task 3

- Grouped company fields into Business details and Record details sections and separated the backend-provided intent score into a clear but restrained summary.
- Refined the company profile, activity timeline, event timestamp/page hierarchy, and expandable metadata using the shared design tokens.
- Improved company detail loading/error/empty states and pagination controls for desktop and mobile layouts. Existing Company detail and company-filtered Activity requests, page order, attribution, retry actions, and navigation are unchanged.

## Task 17 — CRM Contacts management page

- Added a protected `/contacts` CRM route and sidebar link using the existing History API route guard and authenticated request provider.
- Added a responsive contact directory using `GET /api/contacts`, with company names resolved from the existing `GET /api/companies` response. The page displays name, email, phone, designation, and company reference/name with loading, empty, error, and retry states.
- Added create and edit forms using `POST /api/contacts` and `PUT /api/contacts/:id`; required fields and optional email are validated client-side, while backend validation messages are shown to the user.
- Added confirmed deletion through `DELETE /api/contacts/:id`, refreshing the list after successful mutations.
- Admin and sales roles see create/edit/delete actions, matching backend permissions. Marketing Managers can list contacts but do not see write controls.
- The backend contact list does not support search or pagination, so neither is presented in the UI.

## Task 18 — CRM Leads management page

- Added the protected CRM `/leads` route and role-aware sidebar navigation. Admin and sales roles can access the page; Marketing Managers see an access message and no Leads navigation entry, matching Lead API permissions.
- Added server-backed title search, status filtering, sorting, and pagination using the existing `GET /api/leads` query fields and response pagination metadata.
- Added create/edit forms using `POST /api/leads` and `PUT /api/leads/:id`, with Company and Contact choices from their existing list APIs. Admin assignee options use Admin-only `GET /api/users`; sales users are assigned to themselves when creating leads and retain the existing assignee when editing.
- Added confirmed deletion, dedicated note retrieval/creation, and confirmed conversion through the existing Lead endpoints. Normal updates do not send `Converted`; conversion remains on the dedicated route.
- API validation and authorization errors remain visible in the CRM. No backend changes or new dependencies were introduced.

## Task 19A — Campaign management backend

- Added Campaign and CampaignAccount Mongoose models. Campaign dates are validated so the end date cannot precede the start date; the join model has a unique campaign/company pair index.
- Added authenticated Campaign list/detail/create/update/delete endpoints and company assignment/removal endpoints under `/api/campaigns`.
- Admin and Marketing Manager can manage campaigns and assignments; Sales Manager and Sales Representative have read-only access.
- Campaign creation derives `createdBy` from the authenticated active user. Responses use safe campaign and company fields.
- Campaign deletion removes only CampaignAccount rows and the Campaign document. Company, User, Lead, and Activity records remain unchanged.
- Added isolated backend API and model tests using only `marketpulse_test` and documented route contracts and relationship behavior.

## Task 19B — Campaign management frontend

- Added the protected `/campaigns` route and sidebar navigation for all four backend read roles.
- Added a responsive campaign list and focused detail panel using the existing authenticated API helper and the documented `/api/campaigns` endpoints.
- Added campaign create/edit forms with field, enum, and date-order validation; added confirmed deletion and company assignment/removal using the existing Companies list API.
- Admin and Marketing Manager receive mutation controls; Sales Manager and Sales Representative remain read-only in the interface, matching backend permissions.
- Added focused Node tests for campaign service contracts, validation, and role access. No dependencies or backend files were changed.

## Task 20 — Essential real-time notifications

- Added the Notification model, authenticated recipient-scoped history/count/read APIs, and a shared HTTP/Socket.IO server.
- Socket connections use the existing JWT verification configuration and handshake auth token, then join a room selected from the authenticated user ID.
- Lead creation and assignee changes persist `LEAD_ASSIGNED` notifications before emitting only to the new assignee; self-assignment and unrelated edits do not notify.
- Added the persistent CRM notification provider and bell panel with unread counts, recent history, live updates, and read actions. Socket failures leave normal CRM use available.
- Added only the required Socket.IO dependencies and focused backend/frontend tests.
