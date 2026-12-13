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
