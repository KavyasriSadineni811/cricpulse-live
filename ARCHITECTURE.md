# CricPulse Live architecture

## System overview

```text
Mobile/Desktop browser
  ├─ React 19 + Vite + Tailwind PWA
  ├─ HTTPS JSON → Express API → PostgreSQL
  ├─ WSS /ws → ball replay + live ball/chat events
  ├─ localStorage → offline read cache + queued predictions
  └─ Service Worker → app-shell cache + wicket notifications

Express API
  ├─ Auth: scrypt password hashes + HMAC-signed 24-hour bearer tokens
  ├─ Match API: scorecards, balls, predictions, leaderboard, chat, Q&A
  ├─ PostgreSQL store: users, matches, balls, predictions, chat messages
  ├─ Simulator: one legal ball every 3 seconds for demo match
  └─ Optional Gemini: moderation, grounded Q&A, innings recap
```

The UI theme uses Royal Blue (`#1e3a8a`) and Stadium Amber (`#f59e0b`). Match ID `demo` is Mumbai Indians (MI) vs Chennai Super Kings (CSK), with five overs and ten wickets per innings, innings transition/target chase, a 3-point recap and an automatically running simulator.

## Browser and API flow

1. On load, the client requests the match, balls after its last seen sequence, and leaderboard. Successful match/ball/chat responses are cached in localStorage.
2. The browser connects to `/ws?matchId=demo&since=<last-sequence>`. The server loads persisted history after that sequence, merges queued live deliveries and deduplicates by sequence before sending. New ball and chat events stream on the same socket.
3. When disconnected, the service worker serves the cached application shell and the client shows the last locally cached match. Cached API state remains readable; predictions may be locally queued and retried after reconnect.
4. The score ask endpoint computes stats in the API from the selected match and persisted delivery records before constructing a Gemini prompt. The model has a fixed refusal path.
5. Wicket notifications are displayed by the browser while new wicket events arrive. The service worker can also display an incoming Push API event, but remote push delivery still needs a subscription persistence/sender service and VAPID deployment configuration.

## Feature matrix

| ID | User/system capability | Key behavior |
| --- | --- | --- |
| M1 | Match card | Live score, wickets, overs, run rate, target and innings status |
| M2 | Live feed | Ball sequence, batter/bowler, runs, wicket, generated commentary and reconnect history |
| M3 | Predictions | Three run buckets (0–5, 6–10, 11+), winner pick, one pick per user/innings/over, lock at over start |
| M4 | Fan chat | Bearer-authenticated posts, live WebSocket broadcast, 5/10s limiter, 422 moderation |
| M5 | Ask the Match | Deterministic stats first, Gemini answer only with configured key, fixed refusal fallback, mic input |
| M6 | Accounts and leaderboard | Signup/login, admin role from server allowlist, match predictions and ranking |
| M7 | Offline/PWA | Manifest, service-worker shell cache, local score cache, queued picks, notification API handling |
| G1 | Server platform | Modular TypeScript/Express, `pg` store, raw `ws`, 3-second simulator |
| G2 | Safety/reliability | Hashed passwords, signed expiring auth, validated payloads, rate limits and moderation outage errors |
| Bonus | Scale/deployment | Render API + PostgreSQL, Vercel static client, horizontally scalable target design below |

## AI usage log

| Operation | Integration | Grounding and degraded behavior |
| --- | --- | --- |
| Ask/Q&A | Google Gemini `gemini-2.0-flash` through the server only | Receives deterministic live scorecard stats. Refusal, missing key, timeout or provider failure yields the fixed refusal response. |
| Chat moderation | Local keyword guard, then Gemini if configured | Model output must classify SAFE/UNSAFE. Unsafe is HTTP 422; unavailable moderation is HTTP 503. |
| Three-point innings recap | Gemini when configured | Prompt includes persisted-innings summary inputs and live aggregates. The deterministic three-item summary remains the fallback. |
| Ball notes | Simulator templates | Delivery notes are generated from recorded play state; they are not represented as per-ball Gemini output. |

Gemini credentials are server-only. Browser code uses only the API and never embeds the model key.

## Data and sequence model

- `matches.next_seq` is incremented while a match row is locked in a database transaction; each stored ball gets a monotonic match sequence.
- `balls` has `(match_id, seq)` as its primary key and is the replay source of truth.
- The WebSocket live queue closes the history-read race. Persisted replay plus queued live events are deduplicated and sorted before the subscriber enters live mode.
- A five-over innings ends after 30 legal balls or ten wickets. The first-innings total sets target to `score + 1`; the chase ends at target, 30 legal balls or ten wickets.
- Auth uses scrypt password hashing and a 24-hour HMAC token; admin is assigned only to configured signup emails.

## Deployment topology

### Current MVP

One Render API process, one PostgreSQL database and one Vercel static client. This is a functional starter deployment, not a measured 100k concurrent-user deployment. Current chat rate-limit state and WebSocket fanout are process-local; the live ball feed is persisted and can replay from PostgreSQL.

### 100k-connected-fan target

```text
Vercel/CDN ── static assets, PWA shell, edge caching
       │ HTTPS/WSS
Global load balancer / WAF
       ├── stateless REST API fleet (autoscaled)
       ├── WebSocket gateway fleet ── Redis/NATS pub-sub fanout
       └── async job queue ── Gemini moderation/Q&A, notifications
                                      │
                     PostgreSQL HA primary + read replicas
                     partitioned match-ball history
                     Redis hot scorecards, leaderboard and rate limits
```

Scale-up steps:

1. **Keep the HTTP API stateless.** Move chat rate limits, auth/session revocation and online-presence state to Redis; store no user affinity in an API process.
2. **Separate socket fanout.** Publish each match event once to a broker (Redis Streams/NATS/Kafka, selected after load tests); subscribe WebSocket gateways by match ID. Use sticky transport only when the chosen proxy requires it.
3. **Protect PostgreSQL.** Keep transactional match updates on the primary; route read-heavy scorecards/replay to replicas after defining acceptable replication lag. Partition or time-slice the `balls` table and retain `(match_id, seq)` ordering/indexes.
4. **Cache derived reads.** Keep current score and leaderboard snapshots in Redis with event-driven invalidation; serve immutable JS/CSS/icons and the PWA shell from the CDN.
5. **Isolate provider calls.** Put Gemini and Web Push sends behind bounded asynchronous workers, quotas, retries with jitter and circuit breakers. Do not block a live ball transaction on an AI response.
6. **Control fanout/backpressure.** Apply per-socket send buffers, slow-client disconnect/replay, message-size caps and per-user/IP limits. Batch non-critical UI events while preserving ball sequence order.
7. **Validate with load tests.** Model 100k concurrent WSS connections, realistic delivery/chat rates, reconnect storms and provider/database failure modes. Set gateway count from measured memory/CPU/network per connection; do not treat 100k as achieved until tested.

## Deployment configuration

- **Render:** backend root `server`; `npm install && npm run build`; `npm start`; configure PostgreSQL URL, strong `JWT_SECRET`, `CLIENT_ORIGIN`, and optional Gemini key.
- **Vercel:** client root `client`; `npm run build`; output `dist`; set `VITE_API_URL` to the public Render origin.
- Browser/API calls use HTTPS and WSS in production. CORS allows the configured `CLIENT_ORIGIN`; use a comma-separated origin list where needed.
