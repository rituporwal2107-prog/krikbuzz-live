# Architecture

## Components

```mermaid
flowchart LR
 UI[Mobile-first browser] <-->|HTTP / JSON / JWT| API[Node HTTP API]
 UI <-->|WS ball sequence / replay| Hub[WebSocket hub]
 Timer[2.8 second timer] --> Engine[Match engine]
 API --> Engine
 Engine --> DB[(SQLite WAL + persistent disk)]
 API --> DB
 Engine -->|after commit| Hub
 Engine -. asynchronous .-> AI[Gemini API]
 AI -. commentary event .-> Hub
 API -->|moderation / fact selection| AI
```

One Render Node process serves static assets, HTTP APIs, timer and sockets on one origin. There are no CORS dependencies. HTTPS is terminated at the hosting edge; clients use WSS in production. A persistent disk stores SQLite, its WAL and settings. All calculated cricket values come from the engine, not the model.

## Storage

| Table | Responsibility / key |
|---|---|
| users | id PK, unique email, salted password hash, server-controlled role |
| balls | global monotonic autoincrement seq PK, match ID, immutable delivery facts and latest commentary as JSON |
| predictions | composite PK (user_id,match_id,innings,over), selected bucket, nullable points |
| chat | id PK, match ID, user_id, text, timestamp |
| settings | local-development JWT secret |

Indexes support match sequence lookups and innings queries. The demo uses one match, but match ID is carried in storage and API URLs. Restart reconstructs current state from the final event, not from an in-memory counter. Each event stores a score snapshot, so replay does not require recomputing the entire match.

## Delivery sequence

```mermaid
sequenceDiagram
 participant T as Simulator
 participant E as Match engine
 participant D as SQLite
 participant W as WS hub
 participant C as Client
 T->>E: Generate outcome
 E->>E: Apply legal ball, runs, wicket, strike
 E->>D: BEGIN; insert ball; score completed predictions
 D-->>E: COMMIT + sequence
 E->>W: Broadcast ball
 W-->>C: type=ball, seq=N
 E-->>E: Start async AI task
 E->>D: Update commentary if generated
 E->>W: Broadcast commentary with ballSeq
```

The mandatory live event contains immediate deterministic commentary. A model chooses one factual line asynchronously from alternatives built using the delivery data. The later commentary event updates the corresponding UI row and storage. A slow/failed provider cannot delay the ball. The event loop runs each short DB transaction synchronously; no await between sequence insertion and broadcast.

## Reconnect and replay

```mermaid
sequenceDiagram
 participant C as Client
 participant W as WebSocket hub
 participant D as SQLite
 C->>W: /ws?matchId=demo&since=42
 W->>D: WHERE seq > 42 ORDER BY seq
 W-->>C: 43,44,45 (replay)
 W-->>C: 46 (live)
```

The server obtains replay, upgrades and registers/writes it in a single event-loop turn. Writes are ordered on each TCP socket. This prevents the gap between reading history and subscribing. The client ignores duplicates and reconnects if a sequence gap occurs. On a fresh page the client reads a recent snapshot and then opens a cursor-based socket; reconnecting the active page sends last applied seq. Slow sockets beyond a 4 MB write backlog are closed, requiring recovery. The native framing implementation supports server text frames and client ping/close; a mature websocket library should replace it for broad protocol compliance at production scale.

## Predictions and chat

Prediction eligibility is calculated from current state; once any delivery (including a wide) occurs in an over, the over is locked. During an active over the following over opens. Before an over starts (including between overs) that over is open. The unique key prevents duplicates. A completed over assigns 10 points for exact bucket, 3 for adjacent, otherwise 0. Wickets can end an incomplete over; its actual runs are scored. Predictions for unplayed overs of an innings that ends early are voided. A transaction couples new ball and scoring.

Chat validation and the rolling 5-per-10-second per-user rate limit run before moderation. Obvious abuse is blocked locally with 422; configured AI returns ALLOW or BLOCK for other messages. Provider failure returns 503 rather than accepting unmoderated messages. The message is stored only on allow, then broadcast. Rate state is in-memory, resets on restart, and should be shared via Redis in multi-instance deployment.

## AI grounding and trust boundaries

The model cannot access the database or change a score. The backend computes facts using stored ball events and score snapshots. Supported intent matching selects the relevant verified fact; next the model selects that exact answer or refusal. This restricts flexibility but prevents invented stats. Unknown questions refuse. Commentary options contain only facts from the delivery (not live real-world teams). The model returns an index, validated by the backend; it cannot introduce names/numbers. Local fallback is visible operationally in logs and commentarySource, not claimed as LLM output.

JWT is signed and expiring; the user's role is re-read from storage on every protected route. Password hashes use unique random salts and scrypt. Admin provisioning requires env values. Fan-provided role is ignored. Text is rendered through textContent. JSON body limits, basic auth/chat/ask rate limits, restricted static path map, CSP and same-origin routing reduce common abuse. Browser tokens are held in localStorage for convenience; a production app should use refresh rotation and hardened session storage. No secrets are committed.

## At 100,000 concurrent fans

The first bottleneck is likely socket egress and connection memory, not cricket calculation: every ball must be replicated to every socket. One Node process and local SQLite do not provide multi-instance coordination. Split simulator into one elected producer; use a durable PostgreSQL event log with transactional outbox, broker (Redis Pub/Sub or Streams), independent horizontally scaled WebSocket nodes, shared rate limits, sticky or cursor-based reconnect and indexed batched replay. Pub/Sub is at-most-once, so reconcile missed sequence against the database; never rely on it as the only durable record. Scale HTTP independently, cache match snapshots and leaderboard, and keep AI in a bounded async queue. Add metrics for p95/p99 fanout delay, socket count, backlog, reconnect replay size, DB commit delay and model failure rate. For replay after prolonged outages, paginate/stream history and persist checkpoints. Current contract implementation returns all requested balls and can be expensive for huge history; initial UI requests last 40 only.
