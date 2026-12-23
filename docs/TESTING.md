# Verification evidence and release checks

Run `npm run check && npm test` on Node 24.

Local automated test results in development:
- 6/6 passing suites.
- 50 connected WebSocket clients x 8 balls = 400 deliveries; no gaps. Observed local maximum latency 27.80 ms in an initial run; 11.47 ms in a later run.
- Ordered reconnect replay after disconnect: missed seq 9 and 10, then live seq 11.
- Role enforcement: fan rejected from simulate; admin accepted.
- Predictions: duplicate rejected, wide locks over, exact points assigned.
- Chat: abuse 422, 5-attempt window enforced, live message delivery.
- Q&A: score grounded, unavailable question refused.
- Restart: disk-backed database retains balls and increasing seq.
- Delayed AI test stub: ball arrives before AI result.
- Syntax checks: Node source and browser JavaScript.
- Production Gemini credentials not available during development. Actual provider integration and quota not verified.
- Local Chromium browser binary unavailable; full visual/E2E browser run not completed. Manual interactive browser and PWA offline checks must be done post deploy.

## After deployment

Run `node scripts/load-live.mjs https://your-service.onrender.com`. Check all 50 clients receive ordered deliveries and each complete delivery arrival spread < 1s. This test observes inter-client spread rather than absolute one-way latency (clock and server instrumentation required). Also check reconnect, signup, admin rejection, chat abuse, prediction score, AI commentary sources, unsupported question refusal, dashboard health, restart persistence, mobile layout and offline cached score.
