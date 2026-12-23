# Krikbuzz Live

An original, mobile-first live cricket match centre for a simulated four-over cricket league. Fictional teams, persistent ball events, replayable WebSocket updates, prediction challenges, moderated fan chat and grounded match Q&A.

## Stack and run locally

- Node.js 24, native HTTP + WebSocket framing, vanilla JavaScript, CSS and HTML.
- SQLite in WAL mode; no third-party npm dependencies.
- JWT (HMAC SHA-256) and salted scrypt password hashing.
- Gemini REST API, when configured, for constrained commentary selection, moderation and question answering.

Requirements: Node.js 24+, Git.

```bash
cp .env.example .env
# Edit .env: use random JWT secret, own admin email/password, Gemini key.
npm start
# http://localhost:3000
npm test
```

On Windows PowerShell, use `Copy-Item .env.example .env`. Node 24's SQLite is built in. A local SQLite file is created automatically. Test fixtures use in-memory or temporary databases. No real secrets included.

## Demo flow

1. Open the match centre. It begins automatically, one delivery every 2.8 seconds.
2. Sign up as a fan; no admin self-registration.
3. Predict the upcoming over: 0–5, 6–10, 11+. One entry, locked as soon as that over starts.
4. Open a second browser, sign in, send chat. It appears live across clients.
5. Ask "Who is the top scorer?" and try a question about a different match; unsupported questions are refused.
6. Disconnect and reconnect. The client resumes from the last sequence and receives missed deliveries in order.

## API contract

All bodies and responses are JSON. Authenticated writes use `Authorization: Bearer <token>`.

| Method | Endpoint | Request / response |
|---|---|---|
| GET | /api/health | {status:"ok"} |
| POST | /api/auth/signup | {email,password,name} → {token,user} |
| POST | /api/auth/login | {email,password} → {token,user} |
| GET | /api/matches | {matches:[{id:"demo",score,seq,nextPrediction,...}]} |
| GET | /api/matches/demo/balls?since=0 | {balls:[...]} exclusive cursor |
| WebSocket | /ws?matchId=demo&since=0 | ball messages: {type:"ball",seq,...} |
| POST | /api/matches/demo/predictions | {innings,over,bucket} |
| GET | /api/matches/demo/predictions | signed-in fan's own predictions |
| GET | /api/matches/demo/leaderboard | {leaderboard:[...]} |
| GET | /api/matches/demo/chat | {messages:[...]} |
| POST | /api/matches/demo/chat | {text} |
| POST | /api/matches/demo/ask | {question} → {answer} |
| POST | /api/matches/demo/simulate | admin only; advances demo one ball |

Over and innings IDs are 1-based. Overs shown on scoreboard use cricket notation (e.g. 1.3 = 9 legal balls). Innings IDs increase across demo cycles. A wide adds one run and does not advance legal ball count.

## Render deployment

See [DEPLOYMENT.md](docs/DEPLOYMENT.md). Use a paid, always-on Render web service with persistent disk for the submission's uptime and storage requirements. Do not use free ephemeral disk for the final submission. Add a Gemini API key with sufficient quota, not a public secret.

## Documentation

- [ARCHITECTURE.md](ARCHITECTURE.md): trust boundaries, database schema, realtime and scale design.
- [PROJECT_UNDERSTANDING.md](docs/PROJECT_UNDERSTANDING.md): beginner-friendly Hinglish code walkthrough, every button to database.
- [VIVA.md](docs/VIVA.md): interview questions and honest answers.
- [TESTING.md](docs/TESTING.md): local evidence, live verification instructions.
- [DEPLOYMENT.md](docs/DEPLOYMENT.md): exact deployment steps and scope.
- [PLAN.md](PLAN.md): five module roadmap.

## Scope and known gaps

This is a single-instance demo, not a production cricket data provider. SQLite with persistent disk is intentional; Redis multi-instance fanout is future work. AI uses constrained selection from verified facts and a limited intent vocabulary; without API credentials, commentary and Q&A have deterministic fallbacks and moderation uses a local abusive-word check. Provider errors can delay/reject chat, but not ball events. Incomplete innings are not modeled as real regulation matches; each fictional four-over innings ends at 24 legal balls or five wickets. PWA shell caches assets and the UI stores the latest score locally; offline browser testing still required. Public deployment and live Gemini verification must be completed before claiming submission readiness.
