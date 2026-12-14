# MarketPulse

MarketPulse is a B2B sales and marketing intelligence platform. The repository contains an authenticated CRM, a separate demo website that records visitor activity, and an Express/MongoDB API.

## Features

- JWT login, session restoration, logout, protected CRM routes, and role-based API access.
- CRM pages for dashboard metrics, companies and intent scores, contacts, leads, and campaigns.
- Lead assignment notifications persisted in MongoDB and delivered in real time with Socket.IO.
- Public demo-site activity ingestion, authenticated activity history, and backend-calculated company intent scores.
- User, company, contact, lead, campaign, activity, and notification API functionality. The demo website currently tracks its existing homepage and returning visitors; it does not include product/pricing pages, a brochure download, or a contact form.

## Technology

- CRM and demo website: React, JavaScript, Vite.
- API: Node.js, Express, Socket.IO.
- Data: MongoDB with Mongoose.
- Authentication: JWT with role-based authorization.

## Repository layout

```text
backend/
  src/config/       MongoDB connection
  src/controllers/  API request handlers
  src/middleware/   JWT and role authorization
  src/models/       Mongoose models
  src/realtime/     Socket.IO server and notification delivery
  src/routes/       Express API routes
  src/services/     Intent scoring and notification services
  src/server.js     HTTP and Socket.IO startup
frontend/client/    Main authenticated CRM
frontend/demo-website/ Separate visitor demo site
docs/               API, architecture, database, testing, and project notes
```

## Prerequisites

- Node.js and npm compatible with the Vite versions in the frontend package manifests.
- A running MongoDB instance or a MongoDB connection string accessible to the backend.

## Configure the backend

From the repository root, copy `.env.example` to `.env`. Set `MONGO_URI` to the database you intend to use, replace `JWT_SECRET` with a unique random secret of at least 32 characters, and set `PORT` to the backend port. The example uses port `5000`; the backend also supports another configured port. Never commit `.env` or real credentials.

The CRM Vite proxy defaults to `http://localhost:5001`. Its socket proxy uses the same target. The demo website's API base URL also defaults to `http://localhost:5001`. Configure the local backend and both frontends to use the same port. For example, either set `PORT=5001` in the root `.env`, or keep `PORT=5000` and set:

- `frontend/client/.env`: `VITE_API_PROXY_TARGET=http://localhost:5000`
- `frontend/demo-website/.env`: `VITE_API_BASE_URL=http://localhost:5000`

The CRM's `VITE_API_BASE_URL` may remain blank when using its Vite proxy. These frontend variables configure API destinations and must not contain secrets. The backend loads the root `.env`; each Vite app loads its own `.env` file.

## Install dependencies

Run once from the repository root:

```bash
cd backend && npm install
cd ../frontend/client && npm install
cd ../demo-website && npm install
```

## Start locally

Start MongoDB, then run each application in a separate terminal:

```bash
cd backend && npm run dev
```

```bash
cd frontend/client && npm run dev
```

```bash
cd frontend/demo-website && npm run dev
```

The backend connects to MongoDB before accepting requests. Its health endpoint is `http://localhost:<PORT>/api/health`, where `<PORT>` is the value configured in the root `.env` (default `5000`). Vite prints the frontend URLs when each development server starts.

## Development Admin account

Public registration always assigns the Sales Representative role. To seed an initial local Admin, add `NODE_ENV=development`, `ADMIN_NAME`, `ADMIN_EMAIL`, and `ADMIN_PASSWORD` to the root `.env`, ensure `MONGO_URI` points to the intended local development database, and run `cd backend && npm run seed:admin`. This explicit command does not run during server startup. Existing accounts are left unchanged. No demo credentials are included; keep local credentials private and out of version control.

## Roles and API documentation

| API area | Read access | Write access |
|---|---|---|
| Users | Admin | Admin |
| Companies | All four roles | Admin and sales roles |
| Contacts | All four roles | Admin and sales roles |
| Leads | Admin and sales roles | Admin and sales roles |
| Campaigns | All four roles | Admin and Marketing Manager |
| Activities | All four roles for reads; event ingestion is public | Public event ingestion |
| Notifications | Authenticated user’s own records | Authenticated user’s own records |

The backend enforces these permissions independently of frontend controls. See [API_DOCUMENTATION.md](docs/API_DOCUMENTATION.md), [DATABASE_DESIGN.md](docs/DATABASE_DESIGN.md), and [architecture.md](docs/architecture.md) for endpoint contracts, data relationships, and request flow. Testing commands and isolation details are in [TESTING.md](docs/TESTING.md).

## Tests and production builds

Backend integration tests must use the isolated `marketpulse_test` database:

```bash
cd backend && TEST_MONGO_URI=mongodb://127.0.0.1:27017/marketpulse_test npm test
```

Run frontend checks from the relevant app directory:

```bash
cd frontend/client && npm test && npm run build && npm run lint
cd frontend/demo-website && npm test && npm run build && npm run lint
```

Do not point automated tests at the normal `marketpulse` application database.
