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

The response does not include the password or its hash. Invalid input returns `400 Bad Request`, an already registered email returns `409 Conflict`, and unexpected server or database errors return a generic `500 Internal Server Error` message. Login, tokens, and authentication middleware are not part of this API yet.
