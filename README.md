# MarketPulse

MarketPulse is an AI-powered B2B sales and marketing intelligence platform. This repository contains the initial project foundation: two independent React frontends and a small Node.js API.

## Technologies

- **CRM frontend:** React, JavaScript, Vite
- **Demo website:** React, JavaScript, Vite
- **Backend:** Node.js, Express.js
- **Database:** MongoDB with Mongoose; the backend connects before starting its HTTP server

## Folder structure

```text
frontend/
  client/                 Main CRM frontend
  demo-website/           Separate demo website
backend/
  src/
    config/               Database connection configuration
    models/               Reserved for future models
    controllers/          Reserved for future controllers
    routes/               API routes
    middleware/           Reserved for future middleware
    services/             Reserved for future services
    utils/                Reserved for future helpers
    app.js                Express app setup
    server.js             HTTP server entry point
docs/                     Project and implementation notes
```

## Run locally

Install dependencies in each app once:

```bash
cd frontend/client && npm install
cd ../demo-website && npm install
cd ../../backend && npm install
```

Start each in its own terminal from the repository root:

```bash
cd frontend/client && npm run dev
cd frontend/demo-website && npm run dev
cd backend && npm run dev
```

Copy `.env.example` to `.env` in the repository root. The default `MONGO_URI` points to a local MongoDB database named `marketpulse`; adjust it if your local setup differs. Start the backend with `cd backend && npm run dev`. It connects to MongoDB before listening. The health check is then available at `http://localhost:5000/api/health`.

## Scope

This foundation does not include authentication, database schemas, dashboards, tracking, intent scoring, or AI features. See `AGENTS.md` for development rules and `docs/` for project notes.
