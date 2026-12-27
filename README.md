# CricPulse Live

CricPulse Live is a mobile-first live cricket companion for the Mumbai Indians (MI) vs Chennai Super Kings (CSK) demo match. The project includes a React 19 + TypeScript + Vite + Tailwind CSS client and a TypeScript + Express + PostgreSQL API with raw WebSockets.

## Features

| ID | Feature | Implementation |
| --- | --- | --- |
| M1 | Live scorecard | MI vs CSK scoreboard with score, wickets, overs, run rate, target, innings and match state |
| M2 | Ball-by-ball | Sequence-numbered timeline, AI-style match notes, three-point innings recap and reconnect replay |
| M3 | Over predictions | 0–5, 6–10 and 11+ run buckets, winner pick, duplicate prevention, and lock at the first ball of the predicted over |
| M4 | Fan chat | Authenticated real-time messages, five-message/10-second feedback, keyword and optional Gemini moderation |
| M5 | Ask the Match | Live-stat aggregation, grounded Gemini Q&A/refusal and Web Speech API voice input |
| M6 | Fans and rankings | Signup/login, predictions, and match leaderboard |
| M7 | Offline-ready PWA | Install manifest, service-worker app shell, cached match data, local prediction queue and browser wicket notifications |
| G1 | Realtime backend | Express API, PostgreSQL, 3-second simulator and raw WebSocket replay |
| G2 | Safer product defaults | Password hashing, signed expiring tokens, admin-only simulation, chat rate limit and moderation |
| Bonus | Shipping and scale | Render/Vercel setup and a 100k-connected-fan target architecture in [ARCHITECTURE.md](./ARCHITECTURE.md) |

### AI usage log

| Capability | Model/logic | Inputs and fallback |
| --- | --- | --- |
| Ask the Match | Gemini `gemini-2.0-flash` when `GEMINI_API_KEY` is configured | Prompt contains the deterministic scorecard aggregate; model is told to refuse unsupported questions. Missing key, API failure, or refusal returns a fixed response. |
| Chat moderation | Keyword pre-check plus Gemini when configured | Gemini returns SAFE/UNSAFE; unsafe text is rejected with HTTP 422. A Gemini outage returns HTTP 503 rather than silently accepting the message. |
| Innings recap | Gemini when configured | Uses the persisted ball record and verified deterministic summary inputs; fallback is three deterministic points. |
| Ball commentary | Simulator-generated delivery text | Derived from the recorded batter, bowler, runs and wicket; no LLM claim is made for each delivery. |

No player-specific or external facts are supplied to the Q&A model. The live answer is grounded in the match totals and aggregate ball stats the server returns.

## Local setup

Requirements: Node.js 20.19+ (Node 22+ recommended), npm, and PostgreSQL.

1. Create a database, for example `cricpulse`.
2. Copy `server/.env.example` to `server/.env`; set `DATABASE_URL` and a random `JWT_SECRET` of at least 32 characters. Optionally set `ADMIN_EMAILS` and `GEMINI_API_KEY`. The API listens on port 4000 by default.
3. In a terminal, install/build/start the API:

   ```powershell
   cd server
   npm install
   npm run build
   npm start
   ```

4. In a second terminal, set up the client:

   ```powershell
   cd client
   Copy-Item .env.example .env
   npm install
   npm run dev
   ```

   The client defaults to `http://localhost:4000`; override `VITE_API_URL` in `client/.env` to point at another API origin.

The backend creates tables and seeds match ID `demo` (MI vs CSK) on startup. Add one or more admin signup email addresses to `ADMIN_EMAILS` before creating those accounts. The simulator advances one legal delivery every three seconds.

## Tests and builds

```powershell
npm --prefix .\server test
npm --prefix .\server run build
npm --prefix .\client install
npm --prefix .\client run build
```

Server contract tests use an in-memory store and do not require a live database. For client/browser validation, use a modern browser with notifications enabled over HTTPS (localhost is also treated as a secure context).

## Deployment

### Render API

1. Create a Render PostgreSQL database and a Web Service connected to this repository.
2. Set the service root directory to `server`.
3. Use build command `npm install && npm run build` and start command `npm start`.
4. Set `DATABASE_URL` from Render, `JWT_SECRET`, optional `ADMIN_EMAILS` and `GEMINI_API_KEY`, and `CLIENT_ORIGIN=https://<your-vercel-domain>`.
5. Keep the WebSocket endpoint on the same HTTPS API origin; clients will connect with WSS automatically.

### Vercel client

1. Import the repository in Vercel and set the project root directory to `client`.
2. Set `VITE_API_URL=https://<your-render-api-host>` in the Vercel project environment.
3. Deploy with the default Vite build (`npm run build`, output directory `dist`).
4. Add the deployed Vercel origin to the Render API's `CLIENT_ORIGIN`. Redeploy both if the origin changes.

PWA install and notification features require HTTPS in production. `VITE_API_URL` is a public client setting; never put server secrets in a `VITE_*` variable.
