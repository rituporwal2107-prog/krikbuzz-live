# Project Understanding (Hinglish)

## Start here: 5 modules

### Module 1 — foundation

Browser me user login karta hai. Backend `src/server.js` me endpoint `/api/auth/login` email se user ko SQLite me find karta hai. `src/auth.js` scrypt se password verify karta hai. Database original password nahi rakhta; salt + hash rakhta hai. Match successful toh JWT sign: payload me user ID, expiry. Browser token localStorage me save karta hai. Protected action me Authorization Bearer header bhejta hai. Backend token signature validate karta hai aur DB se role read karta hai. Signup role fan fixed hai. Admin sirf env se seed hota hai.

`src/db.js` creates the tables, indexes, transaction wrapper. SQLite embedded relational database hai. Server process directly database file ko access karta hai, separate DB server nahi. WAL concurrent readers ko help karta hai; persistent disk ke bina deploy restart par data ja sakta hai.

`src/cricket.js` is the pure scoring engine. Input previous state + delivery outcome, output new score snapshot. Wides run add karte hain, legalBalls nahi. Over count integer division and remainder: 7 legal balls = 1.1 overs. Run rate = runs * 6 / legal balls. Batter runs exclude wide; wicket updates batting order. Strike changes on odd runs and over completion. Demo has two fictional teams, 4 overs per innings, 5 wickets max. It loops forever; innings ID monotonically increases.

### Module 2 — realtime engine

`src/match.js` Match class manages lifecycle. `tick()` generates next delivery, computes score, creates event and calls DB transaction. Balls table uses AUTOINCREMENT sequence. Transaction commits before broadcast so client never gets a ball that was not saved. State lives in the last stored event and RAM for fast reads. Restart loads final event and next seq is database-generated.

`src/hub.js` Hub manages sockets in a Set. HTTP upgrade switches to WebSocket handshake (101); server computes accept from client key. Server sends text frames; each socket receives same encoded ball. On disconnect remove socket. Send backlog too large toh disconnect slow client instead of growing RAM.

Reconnect: client lastSeq = 42. WS /ws?matchId=demo&since=42. Server SELECT WHERE seq > 42 ORDER BY seq. Since the synchronous upgrade, replay and registration happen together, simulator cannot interleave. TCP maintains order. Client updates lastSeq only for valid next event and ignores duplicates. Gap detect toh reconnect. HTTP balls API uses same cursor for fallback/recovery.

Prediction: `Match.nextPrediction()` chooses next unstarted over. User POSTs innings, over, bucket. `Match.prediction()` checks currently open target and DB unique constraint. If already submitted or locked, 409. At completion of over the transaction assigns points. Adjacent bucket = 3, exact = 10. `leaderboard()` groups user predictions by ID, SUM(points), ordered descending. Live leaderboard sent after scoring. No client decides their score.

### Module 3 — fan APIs and AI

`src/server.js` maps method + path to handler. It validates body size/type, authorization, input fields, match ID. Return statuses: 200 success, 201 created, 400 bad input, 401 unauthenticated, 403 wrong role, 404 missing route, 409 conflict, 422 chat rejected, 429 rate exceeded, 503 moderation unavailable.

Chat flow: Send button → app.js → POST /chat with Bearer token → auth → rolling per-user time window (max 5 attempts in 10 seconds) → local abuse check and Gemini moderation → DB insert → websocket chat event → browser render. Rejected text never stored. If AI configured but unavailable, fail closed rather than publishing.

AI commentary: after ball committed, deterministic immediate commentary sent. `ai.commentary()` calls Gemini asynchronously, selects validated index from two lines which use only trusted ball details. On AI success update ball event and send a separate commentary event. AI delay does not delay scoreboard. No API key: deterministic fallback, not actual AI. Provider timeout 6.5 sec; maximum four in flight.

Ask flow: user question → server validation → `match.facts()` calculates score, top batter, wickets, run rate, boundaries using stored data → rule classifier checks supported intent → AI selects exact verified fact or refuses → response. No arbitrary AI-generated numeric answer. Unknown question receives refusal. This intentionally limited design trades language flexibility for factual grounding.

### Module 4 — frontend

`public/index.html`: semantic markup, scoreboard, feed, prediction buttons, leaderboard, input forms and auth dialog.
`public/styles.css`: responsive grid, mobile stack, high-contrast dark palette, focus states.
`public/app.js`: fetch API wrapper, JWT storage, score render, websocket connect/reconnect, recent deliveries, input handling. Data rendered with textContent (not unsafe HTML). Browser stores last 60 balls for offline display. On initial entry fetch match & last 40 balls, then subscribe from actual final sequence. PWA manifest & service worker cache shell on HTTPS. Offline page can show cached score; no offline chat or prediction. Fresh visit without cached data cannot show score offline.

| UI action | JS handler | Backend/data |
|---|---|---|
| Page open | boot() | GET matches, balls, leaderboard; WS replay |
| Sign in | auth-form | POST login, users read, JWT |
| Create account | auth-form | POST signup, unique user insert |
| Prediction bucket | button click | POST predictions, validate open + unique insert |
| Chat Send | chat-form | POST chat, moderation, chat insert, broadcast |
| Ask | ask-form | POST ask, read facts, AI selection |
| Sign out | auth-button | clear local token |
| Ball arrives | ingest() | render new state, persist browser snapshot |

### Module 5 — testing and release

`test/core.test.js` tests scoring, over completion, authentication roles, duplicate/locked predictions, chat abuse/rate limits, Q&A refusal, persistent restart, asynchronous AI and 50-client WebSocket fanout/reconnect. `scripts/load-live.mjs` is a real deployed-URL fanout test. CI runs npm check and test for commits. `render.yaml` declares paid service, persistent disk, Node version, health check and secrets. Render handles HTTPS and restart. Source is portable without npm dependencies.

## How to explain in a 2 minute demo

Start by opening two tabs and show their identical changing score. Point out an over uses legal deliveries, not all deliveries. Sign in, predict, then show leaderboard after over. Chat to second tab, try abusive message. Ask a stored stat and unknown question. Disconnect network, reconnect and inspect sequence cursor. Explain each stage, then show ARCHITECTURE.md and the 50-client test.

## What is not implemented at production level?

Multi-node Redis fanout, database sharding, guaranteed AI availability, full natural-language semantic question handling, actual pro cricket rules/data, push and voice. Custom WebSocket framing is limited and should be replaced by battle-tested ws library. The current disk is one node; no horizontal scale with a local disk. See architecture scaling plan. Be honest in walkthrough.
