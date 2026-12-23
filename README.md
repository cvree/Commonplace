# 🦤 Dodo

**Your Discord server, upgraded with a brain.**

Post anything (a thought, an Instagram reel, a YouTube link, a quote, a gift idea, a skin check-in) and Dodo quietly:

- **files it** into the right list or channel, with no commands
- **summarizes links** into plain-English takeaways with the source link
- **remembers everything** and answers questions with jump links to the original messages
- **plans with you**: reminders, Google Calendar, and a weekly review every Sunday with charts
- **organizes your life into 7 areas**: Body, Heart, Mind, People, Work, Money, Home. Your server is sorted to match, quiet channels are archived, and a monthly gardener keeps it tidy. Every Sunday the **steward** keeps your own categories in the same shape: channels you use move up, quiet ones go to the archive (and come back when you use them), a new channel that repeats one you have gets a "use #that instead?", and the archive gets weeded. `/server transfer` moves every message from one channel or thread into another, then offers to delete the old one. Always undoable.
- **runs 52 life systems with you**: a morning and evening check-in with tap-to-check habits, one-time setups 2 at a time, weekly, monthly and yearly routines on their day, and a weekly recap
- **keeps your Instagram saves**: reels you share land in your own saves library, and `/saves` brings over everything you saved before (one file from Instagram, walked through with buttons). Your collections become folders, Dodo can sort the rest, and you search by meaning: _"that pasta reel"_. See [docs/saves.md](docs/saves.md)
- **sees your photos and numbers**: skin selfies, screenshots, "slept 7h" become searchable and chartable
- **tracks your game time**: opt in with `/games on` and Dodo logs when you play what, with a weekly summary only you see
- **tracks your screen time**: send a screenshot of Screen Time (iPhone) or Digital Wellbeing (Android) and Dodo logs your total and top apps; `/screentime on` shows you exactly where to tap
- **adds up your food**: post meals the way you already do ("12.19 food 10am 2 slices bacon, 0.75lb steak", photos of packages welcome) and `/macro 12.19` gives that day's calories, protein, sugar, carbs, fat, fiber and sodium, estimates what you didn't write, and compares it with your usual
- **shows your day in one view**: `/timeline` lines up habits, saves, reminders, calendar, games and screen time, and every Sunday a weekly recap lands in #weekly-recap: your weight line and other trends, habits, screen time, games, what went well and what slipped (no streaks)
- **prints your day**: `/printout` makes a one-sheet, double-sided PDF with your day, the week's big news, a sudoku, a word search made from your day, and more
- **makes you a morning paper**: Dodo Daily (`/printout edition style: Dodo Daily`) is a four-page paper built from your goals, saved words, plans and interests: a planner, a news page, a story with a word hunt, and a page of games with the answers under the fold. See [docs/dodo-daily.md](docs/dodo-daily.md)
- **does what you say**: "print my paper", "what did I eat yesterday", "turn on screen time" in a DM run the feature; `/dodo` shows every feature as a button, and 14 commands cover the rest
- **explains itself**: a #welcome-to-dodo guide with a living FAQ, `/guide`, a walkthrough that sets up each feature with you as you go, `/guide question:` in plain words, and dates and times on everything it saves
- **works from the Gemini app**: "what did I save about retinol?" or "save this chat to my Discord"

Built for a small household server (you, your partner, a couple of friends), with real privacy between members.

> Status: **first version built.** Set it up with [`docs/SETUP.md`](docs/SETUP.md) (about 30 minutes, $0).
> See [`docs/LIFE.md`](docs/LIFE.md) for the life areas, the 52 systems and the gardener, [`docs/PLAN.md`](docs/PLAN.md) for what's built and what's next, and [`docs/RESEARCH.md`](docs/RESEARCH.md) for the tools and competitors it learned from.

## How it feels
- Share a reel from your iPhone to **#inbox** → a minute later: 3 plain takeaways, the link, filed under 🎬.
- "Mom would love that pottery class" → 🎁, added to the pinned gift list under **Mom**.
- "remind me to call grandma Sunday 5pm" → ⏰, pinged Sunday with Done / +1 hour / Tomorrow.
- "what was that retinol thing?" in **#ask** → a short answer with links to the original messages.
- "skin 6/10" → 📈, and a trend chart lands in the Sunday review.
- 8:00 → "☀️ Morning, Sam": 💧 Water · 🏃 Workout · 🛡️ Focus. Tap what you did. Sunday's recap: "✅ Solid: 💧 Hydration (7/7)".
- "Mom's birthday is March 3" → a ping on Feb 24 with the gift ideas you saved for her.
- In the Gemini app: "save a summary of this chat to my Discord" → it shows up in #inbox, already sorted.

## Privacy
Each channel is **full** (read by the AI), **save-only** (kept and searchable, never sent to the AI), or **off** (ignored). Answers never show anyone something they can't already open.

## Stack
TypeScript · discord.js · Gemini API (Google AI Pro credits) · MCP connector for the Gemini app and Claude · SQLite with full-text search (built into Node) · one small free Google Cloud server

## Develop
```bash
npm install
cp .env.example .env   # add your tokens
npm test        # 65 tests, no keys needed
npm run eval    # how well it sorts, using your Gemini key
npm run dev
```
