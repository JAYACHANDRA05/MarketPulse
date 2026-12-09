# Database design

The backend connects to MongoDB through Mongoose using the `MONGO_URI` environment variable.

## User

`backend/src/models/User.js` defines the initial User document:

| Field | Type | Rules |
|---|---|---|
| `name` | String | Required; trims surrounding whitespace |
| `email` | String | Required; unique; lowercases and trims |
| `password` | String | Required; excluded from normal queries with `select: false` |
| `role` | String | Required; one of `Admin`, `Sales Manager`, `Sales Representative`, or `Marketing Manager`; defaults to `Sales Representative` |
| `isActive` | Boolean | Defaults to `true` |
| `createdAt` | Date | Added automatically by Mongoose timestamps |
| `updatedAt` | Date | Added and maintained automatically by Mongoose timestamps |

The schema declares a unique index on `email` and a regular index on `role`. Field options create these indexes directly; no duplicate schema-level indexes are declared.

The password is not hashed yet. Password hashing and authentication are outside this model task and must be implemented before storing real user credentials.
