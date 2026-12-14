# Learning notes

- Vite provides the development server and build tooling for each React application.
- Express mounts route handlers onto URL paths; the health route responds with JSON.
- Mongoose connects to MongoDB using the URI stored in `MONGO_URI`; the backend waits for that connection before accepting API requests, including health checks.
- A Mongoose schema describes document fields, validation rules, defaults, and indexes; the model provides the interface used to work with that collection.
- `timestamps: true` adds and maintains `createdAt` and `updatedAt` automatically.
- `select: false` omits a field from normal query results. It does not encrypt or hash the stored value.
- Schema field options such as `unique: true` and `index: true` declare MongoDB indexes; declaring a second equivalent index can create unnecessary duplication.
- Bcrypt hashes passwords in a one-way process; the original password is not recovered from its hash. Password comparison checks an entered value against the stored hash.
- Bcrypt salt rounds control the work required for hashing. Twelve rounds make each hash deliberately slower, which raises the cost of guessing passwords if hashes are exposed.
- A public registration controller should accept only fields the user is allowed to set, validate and normalize them, then call the shared password hashing utility before saving through the model.
- Safe API responses should be built from an explicit list of public fields. This prevents password hashes and other internal data from being included accidentally.
- A database unique index is the final protection against duplicate emails when two registration requests arrive at nearly the same time; the API should handle duplicate-key errors as conflicts.
- A JWT is signed, not encrypted: its claims can be read by anyone holding the token, so it should contain only needed values such as a user ID and role, never a password or secret.
- The JWT signing secret belongs in an environment variable and must be a long, unique random value. An expiration limits how long a token remains valid; this API uses a configurable duration that defaults to one day.
- Login must explicitly select a password field marked `select: false`, compare the submitted password with its bcrypt hash, and use the same generic response for an unknown email and a wrong password.
- Bearer authentication reads a token from the `Authorization` header and verifies its signature and expiration before trusting its claims.
- A valid token alone is not enough: loading the user from MongoDB lets the API reject deleted or inactive accounts and use the account's current role.
- Attach only the user fields a route needs to the request. Selecting safe fields from MongoDB and explicitly constructing `req.user` keeps password hashes out of downstream handlers.
- Authentication middleware should be added to individual protected routes when needed; applying it globally would also block public routes such as registration.
- Role authorization is a separate middleware step after authentication: authentication establishes `req.user`, then `authorizeRoles(...allowedRoles)` decides whether the current role may continue.
- Return HTTP 401 when the authenticated user is missing and HTTP 403 when a signed-in user lacks permission. Validate configured roles against the model's role enum so spelling mistakes fail clearly during route setup.
- RBAC allow lists belong on specific routes with a defined access policy; adding a reusable middleware does not mean applying it globally.
- Read endpoints should select only the fields they need and build JSON from an explicit safe-field allowlist, even when sensitive schema fields default to unselected.
- Validate an incoming MongoDB ObjectId before calling `findById`; this distinguishes malformed IDs (HTTP 400) from valid IDs with no matching record (HTTP 404).
- For an Admin-only endpoint, compose the existing authentication middleware first and role authorization second, keeping public routes unaffected.
- Database seeding is a one-time script that inserts initial development data into MongoDB; it is separate from server startup and public API routes.
- A development seed script should verify its environment before connecting, use existing hashing utilities for passwords, and leave matching existing accounts unchanged.
- Keep seed credentials in a private local `.env`; commit only placeholder variable names and example values so real development credentials are not exposed in source control.
- Admin-only user creation should compose authentication and role authorization on the route, validate requested roles against the model enum, hash passwords with the shared utility, and build responses from safe fields.
- A Mongoose reference stores another document's ObjectId; before accepting an optional assignment, the API should verify the referenced user exists and is active.
- Role-specific company routes can reuse the same authentication middleware with separate role allow lists for creation and listing.
- Mongoose schema indexes support common lookups without requiring unique values; only fields explicitly marked unique should reject duplicates.
- A detail endpoint should validate an ObjectId before querying, distinguish malformed IDs from missing records, and reuse the list endpoint's safe projection and response mapper for consistency.
- For partial updates, construct an explicit allowlisted `$set` object and enable Mongoose update validators; this prevents client fields outside the API contract from being written and leaves omitted fields unchanged.
- When a nested object is partially updated, merge supplied nested properties with the stored values before setting the object so required sibling fields are preserved.
- A Mongoose ObjectId reference records a relationship without embedding the related document; an API can return the reference ID and avoid exposing unrelated company fields.
- Non-unique indexes can speed up email lookups without enforcing a one-contact-per-email rule; a compound index can support queries on a person's first and last name together.
- Detail and update endpoints should share the same safe response mapping as list/create endpoints; validating path IDs before querying distinguishes malformed IDs from missing records.
- For reference-field updates, validate both the ObjectId format and the referenced document's existence before writing the allowlisted update.
- A delete route should validate its ObjectId before querying, distinguish an invalid ID (400) from a missing record (404), and return a small success message instead of the deleted document.
- MongoDB references do not automatically delete related documents; deleting a Contact removes only that contact unless an explicit cascade policy is added.
- A lead can store ObjectId references to Company, Contact, and User documents; controllers should verify that supplied references exist and enforce cross-reference rules such as the contact belonging to the selected company.
- A note subdocument can have its own author reference and timestamp while remaining embedded in its lead; validate each supplied note before creating the parent document.
- Keep lifecycle fields such as `convertedAt` under server control until a conversion workflow exists, and retain a Campaign reference without accepting unverified campaign data before campaign functionality is implemented.
- When an update changes one side of a related-reference pair, validate the resulting pair using both new and existing values; checking only a newly supplied contact can leave an existing lead linked to a contact at another company.
- Partial updates should use a strict field allowlist and `$set` so protected nested data and omitted fields remain unchanged; enable Mongoose validators on update queries for schema rules.
- Append-only subdocument operations should use MongoDB `$push` so concurrent note requests do not replace previously stored notes; derive author and timestamp metadata on the server.
- Return only the fields needed by note clients, even when a subdocument has an internal MongoDB ID.
- Removing a MongoDB document also removes its embedded subdocuments; separate documents referenced by ObjectId remain unless the application explicitly deletes them.
- Lifecycle transitions should use a dedicated endpoint that sets server-managed timestamps; an atomic conditional update can prevent repeated or concurrent conversions.
- Validate and guard privileged state transitions in both the dedicated action route and general update route, while leaving unrelated allowed updates intact.
- Escape user-provided text before building a regex so search input is treated literally rather than as a pattern.
- Apply identical MongoDB filters to list queries and `countDocuments` so pagination totals describe the same result set; validate sort fields and page sizes before building queries.
- Event records often need a domain timestamp for when the event occurred; avoid automatic document timestamps when they would duplicate the event time without adding useful information.
- A custom document validator can enforce a choice between alternative identity references, such as a known company or an anonymous visitor, without requiring both.
- Mongoose `Mixed` fields allow event-specific metadata, while an enum keeps the core event type constrained to supported values.
- Public event-ingestion routes can accept anonymous visitor activity without weakening authentication on neighboring routes; mount the route separately and leave protected routers' middleware unchanged.
- Server-generated event timestamps and explicit input allowlists prevent clients from rewriting event history or setting future campaign attribution fields.
- Read APIs should reject unknown filters rather than silently ignore misspelled parameters, and use one shared filter object for both paged records and counts.
- For event-time ranges, apply inclusive `$gte` and `$lte` bounds and validate both dates and their ordering before querying.
- A derived score can be recalculated from its source events and stored on the owning document without maintaining a second score-history collection; idempotent recomputation is easy to verify by running it twice.
- Apply score caps after summing event contributions, while keeping uncapped per-event counts and points in the breakdown so the result remains explainable.
- Save an incoming event before recalculating a derived company score. If the follow-up calculation fails, return an explicit failure that includes the saved event rather than pretending the whole operation succeeded or deleting valid event history.
- Recalculate only when an event has a company reference; anonymous visitor events remain valid and do not trigger company scoring.
- Browser localStorage can persist a visitor identifier across visits, while sessionStorage keeps a session identifier scoped to the current tab session; both can fail, so an in-memory fallback keeps tracking from disrupting the page.
- A Vite `VITE_` environment variable can configure a public API base URL at build time. Public frontend configuration must not contain secrets.
- Best-effort analytics should return a failure result for network or HTTP errors instead of throwing into the page flow; page components can decide whether to await it or send it without blocking user actions.
- To distinguish a returning visitor from a refresh, compare the persistent visitor ID with a visitor marker stored for the current tab session. Persist a repeat-event marker in sessionStorage before sending so retries, refreshes, and route changes do not emit another repeat event for that tab.
- In React development StrictMode, mount effects may run more than once to reveal unsafe side effects. Deduplicate page events for the current page view before sending so one visit is not recorded twice.
- When a backend issues a Bearer JWT without an HttpOnly-cookie flow, sessionStorage keeps the token scoped to the browser tab and survives reloads; JavaScript can still read it, so it is not equivalent to an HttpOnly cookie and requires normal XSS precautions.
- Verify a stored token with the backend's current-user endpoint on refresh. A 401 means the token is no longer valid and should clear the local session; a temporary network failure should remain distinguishable from an expired token.
- A small client-side route guard can prevent protected React views from rendering before authentication restoration completes, then redirect anonymous users to login and signed-in users away from the login page.
- A Vite `/api` development proxy lets the client and API communicate locally without adding backend CORS behavior; deployed cross-origin API hosts still need an appropriate CORS policy or same-origin proxy.
- The Companies API provides the calculated score as part of each company record; the frontend should display that value and derive only its human-readable range label, never recompute or edit the score.
- An authenticated list page can reuse the auth provider's Bearer-token request function. Keep loading, empty, and retryable error states separate, and preserve 401 handling in the shared authentication layer.
- A Company details route can pass its MongoDB ID to both `GET /api/companies/:id` and the Activity list's `companyId` filter; the Activity API already sorts newest-first and returns pagination metadata, so the client can page through history without re-sorting or fetching unrelated visitor records.
- Keep Company profile and Activity timeline requests in independent UI states so a secondary timeline failure does not hide successfully loaded Company details.

## Dashboard totals and API pagination

Dashboard totals must come from the whole dataset. The Company and Contact list APIs currently return unpaginated arrays, so their lengths and the Company intent distribution cover every returned record. The Lead API is paginated and provides `pagination.total`; the dashboard reads that metadata instead of counting the one Lead returned for the request. A role-based 403 for Leads is displayed as unavailable rather than as a misleading zero. The Activity list is already sorted newest-first, which makes its first page suitable for a recent-events panel.

## CRM shared design tokens

Central CSS custom properties in `frontend/client/src/index.css` keep the CRM palette, spacing, radii, focus ring, and surface shadow consistent. Page styles in `App.css` refer to those variables instead of repeating most raw colors. The global `:focus-visible` rule keeps keyboard navigation visible without adding dependencies or changing route or authentication behavior. Semantic status and intent colors remain separate tokens so status meaning is clear while the shared components follow the same sizing.

## Dashboard and Companies presentation

Dashboard cards work best when their values share a baseline and labels have enough contrast without competing with the numbers. Intent distribution can be read more quickly when each band includes its numeric score range and a count alongside its proportional bar. For dense tables on narrow screens, keeping the minimum table width inside an overflow container allows horizontal inspection without expanding the full page. Shared status and intent pills use one height and type scale while retaining their semantic colors.

## Company profile and activity presentation

On a record detail page, grouping fields by purpose makes the profile easier to scan than placing all values in one uniform grid. A key backend score can be visually prominent through its type size and spacing without suggesting extra analytics. Timeline entries benefit from separating the event label, page, and timestamp, while `details`/`summary` keeps optional metadata available without crowding each row. Responsive detail grids and wrapping pagination controls keep long values and actions usable on narrow screens.

## Contact management frontend patterns

A contact response contains `companyId` but not the company name. The directory can display names by joining that reference with the existing Company list response in the frontend, while retaining an ID suffix fallback if a company name cannot be resolved. Contact mutations use the existing shared authenticated request function and exact backend routes. UI role checks can hide actions that the current role cannot use, but the backend remains responsible for authorization. Since the Contact list API has no search or pagination support, the page does not claim to provide either.

## Lead management frontend patterns

The Lead list API accepts title `search`, `status`, `sortBy`, `order`, `page`, and `limit`, and returns an authoritative total and page metadata. The frontend should send these options to the backend and render that metadata instead of filtering or slicing its current page. Contact and Company list APIs provide reference IDs that can be mapped to labels. The Users list is Admin-only, so a sales role must not call it; the current UI assigns newly created leads to the authenticated sales user and preserves a stored assignee during edits. `Converted` is protected from normal updates and should only be set by the dedicated conversion API. Lead notes similarly use their dedicated endpoints so author and timestamp remain server-managed.

## Campaign persistence and permissions

Use a join collection for many-to-many Campaign/Company assignment and enforce pair uniqueness with a compound MongoDB index. Validate all company references before writing assignments, and keep authorization on each route: read roles can list and view while only the configured marketing/admin roles can mutate. Campaign deletion should clean up join rows explicitly without cascading into referenced business records; optional Campaign references in Leads and Activities remain untouched until a separate attribution policy is defined.

The Campaign UI can keep list and detail requests on the existing authenticated API helper, and fetch company choices from the existing Companies endpoint. UI role checks keep write controls out of sight for read-only roles, while the backend remains the permission authority. Converting date-only form values to UTC midnight avoids browser-local timezone shifts in campaign schedule dates.
