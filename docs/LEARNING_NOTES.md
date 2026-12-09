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
