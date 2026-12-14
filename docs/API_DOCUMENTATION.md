# API documentation

## Health check

`GET /api/health`

Returns HTTP 200 with JSON while the Express server is running. The handler does not query MongoDB, though the backend connects to MongoDB before it starts listening.

```json
{
  "status": "ok",
  "message": "MarketPulse server is running"
}
```

## Register a user

`POST /api/auth/register`

Creates a public user account. The server always assigns the `Sales Representative` role and uses the User schema's default active status. A `role` value in the request is ignored.

Request body:

```json
{
  "name": "Jay",
  "email": "jay@example.com",
  "password": "<your password>"
}
```

Successful response (`201 Created`):

```json
{
  "message": "User registered successfully.",
  "user": {
    "id": "<user id>",
    "name": "Jay",
    "email": "jay@example.com",
    "role": "Sales Representative",
    "isActive": true,
    "createdAt": "<timestamp>"
  }
}
```

The response does not include the password or its hash. Invalid input returns `400 Bad Request`, an already registered email returns `409 Conflict`, and unexpected server or database errors return a generic `500 Internal Server Error` message.

## Log in

`POST /api/auth/login`

Checks an account's email and password. Email is trimmed and normalized to lowercase. Password comparison uses the stored bcrypt hash.

Request body:

```json
{
  "email": "jay@example.com",
  "password": "<your password>"
}
```

Successful response (`200 OK`):

```json
{
  "message": "Login successful.",
  "token": "<signed JWT>",
  "user": {
    "id": "<user id>",
    "name": "Jay",
    "email": "jay@example.com",
    "role": "Sales Representative",
    "isActive": true,
    "createdAt": "<timestamp>"
  }
}
```

The token contains the user's `id` and `role` claims and expires after one day by default. Configure `JWT_SECRET` and optionally `JWT_EXPIRES_IN` in the repository-root `.env`. Add these settings to an existing `.env` rather than replacing that file. The secret must be a unique random value of at least 32 characters; the placeholder in `.env.example` is not a usable secret.

Invalid or missing input returns `400 Bad Request`. Unknown email and incorrect password both return `401 Unauthorized` with the same generic message. A valid login for an inactive account returns `403 Forbidden`. Missing or insecure JWT configuration and other unexpected errors return a generic `500 Internal Server Error` response.

## Get the current user

`GET /api/auth/me`

Requires an access token in the `Authorization` header:

```text
Authorization: Bearer <JWT>
```

Successful response (`200 OK`):

```json
{
  "user": {
    "id": "<user id>",
    "name": "Jay",
    "email": "jay@example.com",
    "role": "Sales Representative"
  }
}
```

The endpoint returns only the authenticated active user's safe fields. It never returns a password or password hash. A missing, invalid, expired, or otherwise unauthorized token returns `401 Unauthorized`. JWT configuration or user lookup failures return a generic `500 Internal Server Error` response. Authentication is applied to this endpoint only; registration, login, health, and unrelated routes remain independently accessible.

## Role authorization for routes

`authorizeRoles(...allowedRoles)` is reusable route middleware for endpoints that need a role restriction. It should run after `authMiddleware`, which sets the current user's role on `req.user`. For example, an Admin-only handler can be mounted with the order `authMiddleware`, `authorizeRoles('Admin')`, then the route handler. The allowed roles are validated against the User model's role enum when the middleware is configured. An unrecognized role (or an empty allow list) throws a clear configuration error; it does not create an open route.

If `req.user` is missing, the middleware returns `401 Unauthorized`. An authenticated user whose role is not allowed receives `403 Forbidden` with a generic message. A permitted role continues to the next handler. This middleware is not applied globally; add it only to routes with an explicit role policy.

## List users

`GET /api/users`

Requires `Authorization: Bearer <JWT>` for an active Admin user. The response contains a `users` array. Each user includes only `id`, `name`, `email`, `role`, `isActive`, `createdAt`, and `updatedAt`; password fields are never returned. An empty collection returns `200 OK` with `{ "users": [] }`. Missing or invalid authentication returns `401 Unauthorized`, and a non-Admin user receives `403 Forbidden`. Unexpected retrieval errors return a generic `500 Internal Server Error` response.

## Get a user by ID

`GET /api/users/:id`

Requires the same Admin bearer authorization as `GET /api/users`. A successful response (`200 OK`) has a `user` object containing only `id`, `name`, `email`, `role`, `isActive`, `createdAt`, and `updatedAt`. An invalid MongoDB ObjectId returns `400 Bad Request`; a valid ID with no matching user returns `404 Not Found`. Missing or invalid authentication returns `401 Unauthorized`, and an authenticated non-Admin receives `403 Forbidden`. Unexpected retrieval errors return a generic `500 Internal Server Error` response.

## Create a user (Admin only)

`POST /api/users`

Requires `Authorization: Bearer <JWT>` for an active Admin user. Provide all four fields in the JSON body:

```json
{
  "name": "Taylor",
  "email": "taylor@example.com",
  "password": "<password of at least 8 characters>",
  "role": "Sales Manager"
}
```

The email is trimmed and converted to lowercase. The role must match one of the User model's roles. The server hashes the password and creates the account as active.

Successful response (`201 Created`):

```json
{
  "message": "User created successfully.",
  "user": {
    "id": "<user id>",
    "name": "Taylor",
    "email": "taylor@example.com",
    "role": "Sales Manager",
    "isActive": true,
    "createdAt": "<timestamp>",
    "updatedAt": "<timestamp>"
  }
}
```

The response never includes the plaintext password or password hash. Missing or invalid fields return `400 Bad Request`; an existing email returns `409 Conflict`. Missing or invalid authentication returns `401 Unauthorized`, and a non-Admin user receives `403 Forbidden`. Unexpected creation errors return a generic `500 Internal Server Error` response.

## Create a company

`POST /api/companies`

Requires a bearer token for an Admin, Sales Manager, or Sales Representative. Required JSON fields are `name`, `industry`, `location.city`, `location.country`, `companySize`, and `status`. Optional fields are `website`, `employeeCount`, `annualRevenue`, and `assignedTo` (a User ObjectId).

```json
{
  "name": "Northwind Analytics",
  "website": "https://northwind.example",
  "industry": "Technology",
  "location": { "city": "Toronto", "country": "Canada" },
  "employeeCount": 125,
  "annualRevenue": 2500000,
  "companySize": "Medium",
  "status": "Prospect",
  "assignedTo": "<active user id>"
}
```

`companySize` must be `Small`, `Medium`, or `Large`; `status` must be `Prospect`, `Customer`, or `Inactive`. Optional numeric fields cannot be negative. When supplied, `assignedTo` must identify an existing active user. The client cannot set `intentScore`; new companies always start at `0`.

Successful creation returns `201 Created` with a `company` object containing the safe company fields and timestamps. Missing or invalid fields and invalid/inactive references return `400 Bad Request`; a nonexistent assigned user returns `404 Not Found`. Missing or invalid authentication returns `401 Unauthorized`. Marketing Managers and other authenticated roles not allowed to create receive `403 Forbidden`.

## List companies

`GET /api/companies`

Requires a bearer token for an Admin, Sales Manager, Sales Representative, or Marketing Manager. Returns `200 OK` with a `companies` array using the same safe company fields as creation. An empty collection returns `{ "companies": [] }`. Missing or invalid authentication returns `401 Unauthorized`; unexpected database errors return a generic `500 Internal Server Error` response.

## Get company details

`GET /api/companies/:id`

Requires a bearer token for an Admin, Sales Manager, Sales Representative, or Marketing Manager. A valid company ObjectId returns `200 OK` with a `company` object using the same safe fields and shape as an item in the `GET /api/companies` response. An invalid ObjectId returns `400 Bad Request`; a valid ID with no matching company returns `404 Not Found`. Missing or invalid authentication returns `401 Unauthorized`. Unexpected database errors return a generic `500 Internal Server Error` response.

## Update a company

`PUT /api/companies/:id`

Requires a bearer token for an Admin, Sales Manager, or Sales Representative. Marketing Managers receive `403 Forbidden`. Supply one or more supported fields in the JSON body: `name`, `website`, `industry`, `location`, `employeeCount`, `annualRevenue`, `companySize`, `status`, or `assignedTo`. Location can be updated in part; an omitted city or country remains unchanged. Optional `website`, numeric fields, and `assignedTo` can be cleared with `null`.

The API validates each supplied value against the Company model. `assignedTo` must reference an existing active user. `intentScore` cannot be changed; the existing value is preserved. Unsupported fields return `400 Bad Request`.

Successful updates return `200 OK` with a `company` object in the same safe format as `GET /api/companies/:id`. An invalid company ObjectId returns `400 Bad Request`; a valid ID with no matching company returns `404 Not Found`. Missing or invalid authentication returns `401 Unauthorized`. Invalid field values return `400 Bad Request`; a nonexistent assigned user returns `404 Not Found`.

## Create a contact

`POST /api/contacts`

Requires a bearer token for an Admin, Sales Manager, or Sales Representative. Marketing Managers receive `403 Forbidden`. Required JSON fields are `firstName`, `lastName`, and `companyId`. Optional fields are `email`, `phone`, and `designation`.

```json
{
  "firstName": "Avery",
  "lastName": "Chen",
  "email": "avery.chen@example.com",
  "phone": "555-0100",
  "designation": "Director",
  "companyId": "<company id>"
}
```

Names and supplied optional strings are trimmed. Email is also lowercased and must have a valid email format. `companyId` must be a valid ObjectId for an existing company. Successful creation returns `201 Created` with a safe `contact` object containing its ID, contact details, company ID, and timestamps. Invalid input or ObjectId returns `400 Bad Request`; a missing company returns `404 Not Found`; missing authentication returns `401 Unauthorized`.

## List contacts

`GET /api/contacts`

Requires a bearer token for any of the four roles: Admin, Sales Manager, Sales Representative, or Marketing Manager. Returns `200 OK` with `{ "contacts": [...] }`. Each result contains contact details, `companyId`, and timestamps. An empty collection returns `{ "contacts": [] }`. Missing or invalid authentication returns `401 Unauthorized`.

## Get contact details

`GET /api/contacts/:id`

Requires a bearer token for any of the four roles. A valid contact ObjectId returns `200 OK` with a `contact` object using the same safe fields and shape as an item in `GET /api/contacts`. An invalid ObjectId returns `400 Bad Request`; a valid ID with no matching contact returns `404 Not Found`. Missing or invalid authentication returns `401 Unauthorized`.

## Update a contact

`PUT /api/contacts/:id`

Requires a bearer token for an Admin, Sales Manager, or Sales Representative. Marketing Managers receive `403 Forbidden`. The JSON body may contain one or more of `firstName`, `lastName`, `email`, `phone`, `designation`, and `companyId`. Supplied names must be non-empty strings. Email is trimmed, lowercased, and validated; phone and designation must be strings or `null`. A supplied `companyId` must be a valid ObjectId for an existing company. Fields omitted from the body remain unchanged, and unexpected fields are rejected.

Successful updates return `200 OK` with the updated `contact` using the same safe response shape as contact listing. An invalid contact ID or invalid field returns `400 Bad Request`; a valid ID with no contact returns `404 Not Found`. An invalid company ObjectId returns `400 Bad Request`, and a valid reference to a missing company returns `404 Not Found`. Missing or invalid authentication returns `401 Unauthorized`.

## Delete a contact

`DELETE /api/contacts/:id`

Requires a bearer token for an Admin, Sales Manager, or Sales Representative. Marketing Managers receive `403 Forbidden`. A valid contact ObjectId is deleted and returns `200 OK` with `{ "message": "Contact deleted successfully." }`. An invalid ObjectId returns `400 Bad Request`; a valid ID with no matching contact returns `404 Not Found`. Missing or invalid authentication returns `401 Unauthorized`.

## Create a lead

`POST /api/leads`

Requires a bearer token for an Admin, Sales Manager, or Sales Representative. Marketing Managers receive `403 Forbidden`. Required JSON fields are `title`, `companyId`, and `assignedTo`. Optional fields are `contactId`, `status`, `estimatedValue`, and `notes`. Status defaults to `New` and must be one of `New`, `Contacted`, `Qualified`, `Proposal`, `Negotiation`, `Converted`, or `Lost`. Estimated value must be a non-negative number. Each note requires non-empty `text` and an `addedBy` ID for an existing active user.

The company and assigned user must exist, and the user must be active. A supplied contact must exist and belong to the supplied company. Invalid input or ObjectIds return `400 Bad Request`; missing referenced records return `404 Not Found`. Success returns `201 Created` with a safe `lead` object containing lead fields, references, notes, and timestamps. `convertedAt` and `campaignId` are server-managed fields and are rejected in create requests; campaign attribution is not automatic.

## List leads

`GET /api/leads`

Requires a bearer token for an Admin, Sales Manager, or Sales Representative. Marketing Managers receive `403 Forbidden`. Supports optional `search` for case-insensitive partial title matching, `status` filtering, `sortBy` (`createdAt`, `updatedAt`, `title`, `status`, or `estimatedValue`), `order` (`asc` or `desc`), and `page`/`limit` pagination. Search text is treated literally. Defaults are `sortBy=createdAt`, `order=desc`, `page=1`, and `limit=10`; the maximum limit is 100. Invalid filter, sorting, or pagination values return `400 Bad Request`.

Successful responses return `200 OK` with `{ "leads": [...], "pagination": { "total", "page", "limit", "totalPages" } }`. `total` counts records matching the same search and status filter as the returned page. An empty result returns an empty `leads` array and `total: 0`, `totalPages: 0`. Missing or invalid authentication returns `401 Unauthorized`.

## Get lead details

`GET /api/leads/:id`

Requires a bearer token for an Admin, Sales Manager, or Sales Representative. Marketing Managers receive `403 Forbidden`. A valid Lead ObjectId returns `200 OK` with a safe `lead` object using the same fields as `GET /api/leads`. An invalid ID returns `400 Bad Request`; a valid ID with no matching lead returns `404 Not Found`. Missing or invalid authentication returns `401 Unauthorized`.

## Update a lead

`PUT /api/leads/:id`

Requires a bearer token for an Admin, Sales Manager, or Sales Representative. Marketing Managers receive `403 Forbidden`. Supply one or more of `title`, `companyId`, `contactId`, `assignedTo`, `status`, and `estimatedValue`. Titles must be non-empty strings; reference IDs must be valid ObjectIds; status must use a Lead status enum value; estimated value must be a non-negative number. `contactId` and `estimatedValue` may be set to `null` to clear them.

The company, contact, and assigned user must exist, and the assigned user must be active. A supplied contact must belong to the effective company. Changing a company's reference while keeping the existing contact is rejected if that contact belongs to a different company. Unsupported fields, including `notes`, `convertedAt`, and `campaignId`, return `400 Bad Request`. Unspecified fields are preserved.

Successful updates return `200 OK` with the updated safe `lead` object. Invalid IDs or field values return `400 Bad Request`; a missing lead, company, contact, or assigned user returns `404 Not Found`. Missing or invalid authentication returns `401 Unauthorized`.

## Add a lead note

`POST /api/leads/:id/notes`

Requires a bearer token for an Admin, Sales Manager, or Sales Representative. Marketing Managers receive `403 Forbidden`. The JSON body accepts only a non-empty `text` string, which is trimmed. The API sets `addedBy` from the authenticated user and sets `createdAt` on the server; client-supplied author or other fields are rejected.

Success returns `201 Created` with the new note's `text`, `addedBy`, and `createdAt`. An invalid lead ID or note body returns `400 Bad Request`; a valid ID with no lead returns `404 Not Found`. Missing or invalid authentication returns `401 Unauthorized`.

## List lead notes

`GET /api/leads/:id/notes`

Requires a bearer token for an Admin, Sales Manager, or Sales Representative. Marketing Managers receive `403 Forbidden`. Returns `200 OK` with `{ "notes": [...] }`, containing only each note's text, author ID, and creation time. Leads without notes return `{ "notes": [] }`. An invalid lead ID returns `400 Bad Request`; a missing lead returns `404 Not Found`; missing or invalid authentication returns `401 Unauthorized`.

## Delete a lead

`DELETE /api/leads/:id`

Requires a bearer token for an Admin, Sales Manager, or Sales Representative. Marketing Managers receive `403 Forbidden`. A valid lead ObjectId is deleted and returns `200 OK` with `{ "message": "Lead deleted successfully." }`. Invalid IDs return `400 Bad Request`; valid IDs without a matching lead return `404 Not Found`. Missing or invalid authentication returns `401 Unauthorized`. Deleting a lead also removes its embedded notes, but does not delete the related Company, Contact, User, or Campaign documents.

## Convert a lead

`POST /api/leads/:id/convert`

Requires a bearer token for an Admin, Sales Manager, or Sales Representative. Marketing Managers receive `403 Forbidden`. The request has no client-controlled fields; the server sets status to `Converted` and records `convertedAt` using its current time. Success returns `200 OK` with the updated safe `lead` object. Invalid IDs return `400 Bad Request`; a missing lead returns `404 Not Found`; a lead already `Converted` or in `Lost` status returns `409 Conflict`. Missing or invalid authentication returns `401 Unauthorized`.

The normal `PUT /api/leads/:id` endpoint rejects a direct change to `status: "Converted"`; use this dedicated endpoint for conversion. Other valid status updates remain available through PUT.

## Record an activity

`POST /api/activities`

This public event-ingestion endpoint does not require authentication. Send `eventType`, `page`, and `sessionId`, plus at least one of `companyId` or `visitorId`. `companyId`, when supplied, must be a valid ID for an existing company. `eventType` must be one of the Activity model's supported event types. Optional `metadata` must be a JSON object. Unsupported fields are rejected; clients cannot supply `timestamp`, `campaignId`, or `_id`.

The demo website currently records `HOMEPAGE_VISIT` from its existing homepage and records `REPEATED_VISIT` once per tab session when a previously stored visitor ID is detected. The existing starter site has no product/pricing pages, brochure download, or contact form, so those event types are not currently emitted by the demo website.

Success returns `201 Created` with a success message and the safe created activity fields. For a company-linked event, the response also includes `intentScoring` with the recalculated score, intent level, and per-event counts and points. Visitor-only events do not include this result. Invalid input returns `400 Bad Request`; a validly formatted but nonexistent company ID returns `404 Not Found`. The Activity model generates the event timestamp on the server.

Activity creation is saved before a linked company's score is recalculated. If scoring fails after the event is saved, the API returns `500 Internal Server Error` with a clear failure message, the safe saved activity, and `intentScoring.status: "failed"`. The event is retained and is not rolled back.

## List activities

`GET /api/activities`

Requires a bearer token for Admin, Sales Manager, Sales Representative, or Marketing Manager. Optional filters are `companyId`, `visitorId`, `eventType`, `sessionId`, `startDate`, and `endDate`. A supplied company must exist, event type must use a supported Activity enum value, and dates must be valid with `startDate` no later than `endDate`. Blank visitor/session IDs and unsupported query parameters are rejected with `400 Bad Request`; an invalid or nonexistent company returns `400 Bad Request` or `404 Not Found` respectively.

Results are sorted by `timestamp` descending. `page` defaults to 1 and `limit` to 10; both must be positive integers and limit cannot exceed 100. Success returns `200 OK` with `{ "activities": [...], "pagination": { "total", "page", "limit", "totalPages" } }`. Count uses the same filters as the result query. Empty results return an empty array and zero total pages. Missing or invalid authentication returns `401 Unauthorized`.

## Get activity details

`GET /api/activities/:id`

Requires a bearer token for Admin, Sales Manager, Sales Representative, or Marketing Manager. A valid Activity ObjectId returns `200 OK` with an `activity` object containing the safe event fields. An invalid ID returns `400 Bad Request`; a valid ID with no activity returns `404 Not Found`. Missing or invalid authentication returns `401 Unauthorized`.

## Notifications

All notification endpoints require a bearer token. Records are always scoped to the authenticated user; clients cannot choose a recipient. `GET /api/notifications?page=1&limit=20` returns `{ "notifications": [...], "pagination": { "total", "page", "limit", "totalPages" } }`, newest first. `GET /api/notifications/unread-count` returns `{ "unreadCount": 0 }`. `PATCH /api/notifications/:id/read` returns `{ "notification": {...} }`; a notification belonging to another user is indistinguishable from a missing record and returns `404 Not Found`. `PATCH /api/notifications/read-all` returns a success message and modified count. Invalid IDs or pagination return `400 Bad Request`.

Lead creation/reassignment notifications use type `LEAD_ASSIGNED`. They are persisted before a `notification:new` Socket.IO event is emitted. Socket clients authenticate with `{ auth: { token } }` during the handshake; tokens in query strings are not accepted. Each authenticated socket joins only its server-selected user room. Event data contains notification fields only, not the recipient identity or JWT.

## Campaigns

All Campaign endpoints require a valid bearer token. Admin and Marketing Manager may create, update, delete, and assign/remove companies. Sales Manager and Sales Representative have read-only access. Campaign responses use `{ "campaign": { ... } }`; list responses use `{ "campaigns": [...] }`. Campaign fields include `id`, `name`, `description`, `type`, `status`, `startDate`, `endDate`, `createdBy`, `createdAt`, `updatedAt`, and (for reads and assignment results) a `companies` array containing safe company summaries. Password or other unrelated record fields are not returned.

### `GET /api/campaigns` and `GET /api/campaigns/:id`

List returns `200 OK` with `{ "campaigns": [...] }` (newest first). Detail returns `200 OK` with `{ "campaign": { ... } }`, including its associated company summaries. Invalid campaign IDs return `400 Bad Request`; missing campaigns return `404 Not Found`.

### `POST /api/campaigns`

Admin and Marketing Manager only. Accept `name`, optional `description`, optional `type` (`Email`, `Event`, `Advertisement`, `Social Media`, `Other`), `startDate`, and `endDate`. `status` may be supplied from `Draft`, `Active`, `Paused`, or `Completed`; it defaults to `Draft`. `createdBy` is derived from the authenticated user and cannot be supplied by the client. Dates must be valid and endDate must not precede startDate. Success returns `201 Created` with `{ "campaign": { ... , "companies": [] } }`. Invalid fields return `400 Bad Request`; an unavailable/inactive creator returns `404 Not Found`.

### `PUT /api/campaigns/:id`

Admin and Marketing Manager only. Accept one or more of the create fields except `createdBy`; omitted fields are preserved. Invalid IDs or fields return `400 Bad Request`, and a missing Campaign returns `404 Not Found`. Success returns `200 OK` with the updated campaign and its associated companies.

### `DELETE /api/campaigns/:id`

Admin and Marketing Manager only. Success returns `200 OK` with `{ "message": "Campaign deleted successfully." }`. Invalid IDs return `400 Bad Request`; missing Campaigns return `404 Not Found`. CampaignAccount assignments are deleted with the Campaign. Related Company/User records and Lead/Activity documents are left unchanged.

### `POST /api/campaigns/:id/companies`

Admin and Marketing Manager only. Accept `{ "companyIds": ["<company id>", ...] }` with at least one distinct valid ID. All referenced companies must exist. Success returns `200 OK` with the updated `{ "campaign": { ... } }`, including company summaries. Invalid IDs/body return `400 Bad Request`, missing Campaign or Company records return `404 Not Found`, and an already assigned pair returns `409 Conflict`.

### `DELETE /api/campaigns/:id/companies/:companyId`

Admin and Marketing Manager only. Removes one assignment and returns `200 OK` with `{ "message": "Company removed from campaign successfully." }`. Invalid IDs return `400 Bad Request`; missing Campaign or Company records, or a pair that is not assigned, return `404 Not Found`.
