# Five-module implementation plan

1. Foundation: schema, player/team model, cricket rules, passwords/JWT.
2. Real-time engine: simulator, monotonic sequence, transaction, WebSocket replay, prediction scoring.
3. Fan APIs and AI: route contract, fan/admin roles, chat/rate limit/moderation, commentary, grounded Q&A.
4. Product: responsive match centre, auth forms, scoreboard, predictions, live chat, PWA shell and local snapshot.
5. Verification & delivery: tests, security review, docs, CI and Render Blueprint, publish repo and deploy.

Local modules 1–5 implementation complete. External release gate: GitHub repository in submitter's account, Render paid disk/service, Gemini key, live test and explicit owner approval. Do not submit until live checks pass.
