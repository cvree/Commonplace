# Commonplace

**Your Discord server, upgraded with a brain.**

Post anything (a thought, an Instagram reel, a YouTube link, a quote, a gift idea, a skin check-in) and Commonplace quietly:

- **files it** into the right list or channel, with no commands
- **summarizes links** into plain-English takeaways with the source link
- **remembers everything** and answers questions with jump links to the original messages
- **plans with you**: reminders and a weekly review every Sunday (Google Calendar coming next)
- **keeps your server organized**: it proposes, previews and builds a better structure
- **connects to your AI**: export everything as a file for any AI today; "log this conversation" from Claude is next

Built for a small household server (you, your partner, a couple of friends), with real privacy between members.

> Status: **first version built.** Set it up with [`docs/SETUP.md`](docs/SETUP.md) (about 30 minutes, $0).
> See [`docs/PLAN.md`](docs/PLAN.md) for what's built and what's next, and [`docs/RESEARCH.md`](docs/RESEARCH.md) for the tools and competitors it learned from.

## How it feels
- Share a reel from your iPhone to **#inbox** → a minute later: 3 plain takeaways, the link, filed under 🎬.
- "Mom would love that pottery class" → 🎁, added to the pinned gift list under **Mom**.
- "remind me to call grandma Sunday 5pm" → ⏰, pinged Sunday with Done / +1 hour / Tomorrow.
- "what was that retinol thing?" in **#ask** → a short answer with links to the original messages.
- Sunday evening → the week in review.

## Privacy
Each channel is **full** (read by the AI), **save-only** (kept and searchable, never sent to the AI), or **off** (ignored). Answers never show anyone something they can't already open.

## Stack
TypeScript · discord.js · Gemini API (free tier) · SQLite with full-text search (built into Node) · one small free Google Cloud server

## Develop
```bash
npm install
cp .env.example .env   # add your tokens
npm test
npm run dev
```
