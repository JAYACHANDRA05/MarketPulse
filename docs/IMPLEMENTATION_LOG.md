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
