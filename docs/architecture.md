# Architecture

## Initial foundation

MarketPulse has three independent applications: a React/Vite CRM client, a separate React/Vite demo website, and an Express API. The backend connects to MongoDB through Mongoose before accepting API requests.

## Current request flow

The backend entry point (`src/server.js`) loads environment variables, connects to MongoDB through `src/config/db.js`, and only then starts the Express app (`src/app.js`). The app mounts health and public auth routes. `src/middleware/authMiddleware.js` is available for route-level protection, but no production route uses it yet. A failed database connection logs an error and exits with a non-zero status.
