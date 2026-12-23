# Deployment — Render (Hinglish)

## 1. Source code push

Extract the project. Open PowerShell or terminal in its root. Create a new **public** repository in the actual submitter's GitHub account, named krikbuzz-live, with no starter README or files. Do not publish secrets or test databases.

```bash
git init -b main
git add .
git commit -m "Krikbuzz Live project"
git remote add origin https://github.com/YOUR-USERNAME/krikbuzz-live.git
git push -u origin main
```

If a Git bundle comes with the package, clone it instead to retain the five implementation commits: `git clone krikbuzz-live.bundle krikbuzz-live`. Then add your actual remote and push. If origin exists from bundle clone, remove it first using `git remote remove origin`. Never claim authorship of AI-assisted work that you did not build or understand; follow the competition's rules.

## 2. Gemini key

Open Google AI Studio and create an API key in your own project. Do NOT paste the key into a public file or send it in chat. Set GEMINI_API_KEY directly in Render's environment variables. The model defaults to gemini-2.5-flash-lite; change GEMINI_MODEL if availability/quotas differ. Expect ~30,000 ball commentary attempts per day while always running. Plan quota/billing and limits; do not assume free tier can handle continuous generation. Confirm provider responses on production.

## 3. Render Blueprint

Render dashboard -> New -> Blueprint -> connect the GitHub repository -> review render.yaml. This config creates a paid Starter web service with 5 GB persistent disk. **Review cost and approve it yourself**. Provide values for ADMIN_EMAIL, ADMIN_PASSWORD (12+ chars), GEMINI_API_KEY when prompted. JWT_SECRET is generated; DB_PATH is /var/data/krikbuzz.sqlite; simulator interval is 2800 ms. Render provides PORT automatically. Click Deploy.

Manual alternative: New Web Service -> select repo -> Node runtime -> build `npm run check` -> start `npm start` -> health /api/health -> paid instance -> attach disk at /var/data -> same env variables. Pin Node 24. Add secret with 32+ random bytes. A paid instance and disk are necessary for this SQLite deployment to remain durable; free Render sleeps and loses local disk data. See https://render.com/docs/free and https://render.com/docs/disks.

## 4. Check live address

- Open service URL and /api/health. Must return status ok.
- Watch several deliveries and ensure totals advance.
- Test signup, login, chat, prediction, refusal and AI features.
- Use Network -> WS -> Messages to see sequences.
- Run `node scripts/load-live.mjs https://YOUR-RENDER-URL` after deployment. It measures client arrival spread (not absolute one-way server latency). Confirm results.
- Restart service and ensure user/score sequence remain in SQLite disk.
- Review dashboard logs for errors, provider quota, disk use and websocket connections.
- Keep account/service funded and running through Jan 31. No uptime guarantee is made by this project.

## Submission fields (adapt honestly)

Repository: actual new public repository URL. Live: actual working Render URL. Suggested text after successful deploy and review:

"Krikbuzz Live is a mobile-first simulated cricket match centre with sequenced ball updates, reconnect replay, over predictions, fan chat and grounded match Q&A. Built with Node.js, SQLite, WebSocket and Gemini, with tested role enforcement and transactional scoring. Next I would add distributed WebSocket hubs, Redis fanout and a durable shared event store."

Do not click submit or attest self-built until the actual submitter has reviewed, understood, tested and verified the applicable rules. Links lock after submission.
