# MarketPulse development guide

## Project purpose

MarketPulse is an AI-powered B2B sales and marketing intelligence platform. This repository currently holds only the initial application foundation.

## Technologies and layout

- `frontend/client/`: main React application, built with JavaScript and Vite.
- `frontend/demo-website/`: separate React application, built with JavaScript and Vite.
- `backend/`: Node.js and Express API; Mongoose is prepared for future MongoDB access.
- `docs/`: architecture, decisions, API, database, implementation, learning, testing, and task notes.

## Development rules

- Keep code beginner-friendly, direct, and easy to follow.
- Keep the two frontend applications independent; run npm commands inside the relevant app directory.
- Keep backend routes, configuration, and future application logic in their corresponding `backend/src/` folders.
- Read secrets from environment variables. Never commit `.env` files, credentials, or real secrets. Update `.env.example` with placeholder names only.
- The API health endpoint must be usable without MongoDB.
- Do not add product features until they are requested. In particular, do not add authentication, schemas, dashboards, tracking, intent scoring, or AI features as part of foundation work.
- Do not commit or push changes unless explicitly requested.
- When adding a feature, document meaningful architecture or API changes in `docs/`.
