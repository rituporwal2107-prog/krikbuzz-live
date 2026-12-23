# Interview / viva

**1. What architecture is used?** Single-origin modular monolith: native Node HTTP API, WebSocket hub, simulator and SQLite persistence. Cricket rules, auth and AI separated into modules.

**2. Why WebSocket?** Persistent bidirectional connection; server pushes ball immediately, unlike polling. HTTP remains for writes and history.

**3. How does missed-ball recovery work?** Each persisted ball has monotonic seq. Client passes last seen seq, server queries greater values sorted ascending, replays before live broadcasts within one synchronous event-loop turn.

**4. Race between replay and subscription?** A single process uses synchronous SQLite and no await between query, registration and replay writes. In multi-instance use replay watermark plus buffered live events and dedupe.

**5. Why store before broadcast?** A delivered ball must be recoverable if connection drops; commit first, then notify.

**6. Why SQLite instead of MongoDB?** Embedded, zero server setup, unique composite constraints and atomic transactions. For a single instance it is simple. Multi-instance needs durable shared database.

**7. Wides and overs?** Wide increments runs only; 6 legal balls = over. Run rate uses legal balls.

**8. Prediction locking?** Server derives unstarted target from last event. Wide counts as start, even though not legal. Reject the old over with 409.

**9. Double predictions?** Composite primary key prevents duplicate even if clients click simultaneously. Server validation plus DB constraint.

**10. How are predictions scored?** Completed-over runs map to 0–5, 6–10, 11+. Exact 10, adjacent 3, otherwise zero. Update in same transaction as delivery completion.

**11. Who decides admin?** Server reads role from DB; public signup always fan. Admin seeded via environment values. JWT role not trusted from client.

**12. How passwords are stored?** Scrypt random 16-byte salt, 64-byte derived hash. Compare timing-safe on login.

**13. AI hallucination prevention?** Computed verified stats only, model returns validated option index, not arbitrary answer. Unsupported intent refuses.

**14. AI slow or unavailable?** Ball broadcasts before AI starts. Immediate deterministic commentary, later optional update. Chat fails closed on moderation failure; Q&A falls back to verified answer.

**15. What breaks at 100k fans?** Socket egress bandwidth, connection memory and replay load. Introduce independent gateways, Redis pub/sub, durable SQL event store, single elected simulator and observability. Use database replay, not Redis alone.

**16. How chat rate limit works?** Per-user sliding timestamp window, 5 attempts in 10 sec; check before provider calls. Production share via Redis.

**17. When 422 vs 429?** Abuse rejected 422; rate exceeded 429.

**18. Does local test prove Render performance?** No; local fan-out latency measured on same machine. Run live script and monitor server/client metrics.

**19. What if DB fails?** No commit means no broadcast. Simulator catches/logs errors and tries on next tick. On recovery state remains at last successful ball.

**20. What is pending?** Real deployment/key activation, verify provider output and live test. Multi-instance Redis and hardened websocket implementation future.
