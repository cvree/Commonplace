# Commonplace: product plan

> **Your Discord server, upgraded with a brain.** Post anything, anywhere: a thought, a reel, a quote, a gift idea, a skin check-in. Commonplace files it, summarizes it, remembers it, reminds you about it, and answers questions with links back to the original message. No commands required.

Built for a household: you, your partner, and maybe one or two friends. Open source and polished enough to show off.

---

## 1. What victory looks like

### The everyday experience (the feel test)
1. **Zero-command capture.** You type or share into Discord and walk away. Within about 5 seconds the bot adds a reaction (📚 filed to Quotes, 🎁 Gifts → Mom, 🧴 Skin log). It only writes a reply when it adds value (a summary card, a question it truly can't resolve).
2. **Share a reel and get the gist.** Instagram or YouTube → share → Discord → `#inbox`. A minute later there's a clean card: title, 3 plain-English takeaways (no jargon, no filler), creator, link, tags. It's also filed in `#videos` under the right topic.
3. **Lists keep themselves.** "Mom would love that ceramic mug class" appears under 🎁 → Mom. The living list (pinned in the channel and stored in the database) updates. Skin entries become a dated log, with products and a 1–10 score pulled out.
4. **Just ask.** "What was the retinol routine that worked last spring?" gets an answer with **jump links to the exact original messages**. Works in any channel or in DMs.
5. **Plans become real.** "Dentist Thursday 3pm" → the bot proposes a Google Calendar event → one tap ✅. "Remind me to text Sam on Friday" becomes a Friday ping.
6. **Sunday weekly review, automatically.** What you logged, a skin and health trend chart, open loops, next week's calendar, upcoming birthdays with matching gift ideas, and 1–3 suggestions.
7. **The server tends itself.** Ask "reorganize my server" (or accept a monthly suggestion). You get a visual preview of the proposed categories and channels → approve → it rebuilds, moves content, and can undo.
8. **Your AI chats flow in.** In Claude: "log this conversation to Commonplace under Projects" → a summary and key decisions appear in Discord. Later, "export a brief on Project X" gives a markdown file you can paste into any AI.
9. **Private stays private.** Your partner's questions never surface your private journal, and the reverse.

### Measurable targets
| Metric | Target |
|---|---|
| Messages filed correctly with no correction | ≥ 90% (measured on a labeled eval set of ~200 real messages) |
| Time from post to filed reaction | under 5 s (p50), under 15 s (p95) |
| Link summary ready | under 90 s for reels and videos under 10 min |
| Commands you *must* type in a normal week | 0 |
| Answers that include a source jump link | 100% of answers drawn from your data |
| Privacy leaks across members (tested) | 0 |
| History imported on day 1 | 100% of existing server messages |
| AI spend | Covered by your subscription where allowed. API spend under a few $/month, measured, with a hard cap. |

### Showcase targets (LinkedIn and portfolio)
- Public repo with a sharp README, a 60-second demo GIF or video, and an architecture diagram.
- A **classifier eval harness** with published accuracy numbers. This shows engineering rigor, not just a demo.
- Built on **Claude Agent SDK + MCP**, with a write-up: "How I turned Discord into an AI second brain for my household."
- Installs in about 10 minutes with `docker compose up` and a setup wizard *inside Discord*.

---

## 2. How it works

```
 Phone / desktop Discord                       Claude.ai · Claude Code · ChatGPT
 (type, share reels, upload photos)            ("log this", "what did I save about…")
            │                                               │
            ▼                                               ▼
 ┌──────────────────────────── Commonplace (one process, runs at home) ───────────────────┐
 │ Discord gateway (discord.js) ── every message, edit, reaction                          │
 │        │                                                                               │
 │        ▼                                                                               │
 │  Ingest → SQLite (source of truth: every message + permalink, FTS5 full-text search)   │
 │        │                                                                               │
 │        ▼                                                                               │
 │  Triage (fast model): type? collection? fields? privacy? confidence?                   │
 │        ├─ note/quote/list item → file it, update living list, react ✅                 │
 │        ├─ link (YT/IG/article) → job queue → fetch → transcribe → summarize → card     │
 │        ├─ metric (skin/health) → structured row → charts                               │
 │        ├─ event/reminder        → propose calendar event or schedule ping              │
 │        ├─ question              → Agent (Claude Agent SDK + in-process tools) → answer │
 │        └─ unsure                → one-tap buttons ("Quotes? Journal? Ignore?")         │
 │                                                                                        │
 │  Scheduler: reminders · weekly review · nightly consolidation · server "gardener"      │
 │  Server architect: plan → preview → approve → build/migrate → snapshot for undo        │
 │  MCP server (HTTPS via Cloudflare Tunnel): search · log_conversation · export_brief    │
 │  Exporter: nightly markdown vault (Obsidian-compatible, optional git commit)           │
 └────────────────────────────────────────────────────────────────────────────────────────┘
            │                         │                          │
      Google Calendar           Claude (subscription        yt-dlp · youtube-transcript-api
      (per-user OAuth)          token or API key)           · Whisper (local) for audio
```

### Key decisions (and why)
| Decision | Choice | Why |
|---|---|---|
| Interface | **Your existing Discord server** | You already live there. Phone share sheet and notifications come free. |
| Language | **TypeScript** (discord.js + Claude Agent SDK TS) | Best Discord library. The SDK is first-class in TS. Same language as the official plugin. |
| Storage | **SQLite** (+ FTS5; `sqlite-vec` later if needed) | One file, zero ops, easy backup. Plenty for 4 users. |
| AI | **A swappable "brain" interface.** Claude via Agent SDK, with a subscription token *where Anthropic's terms allow personal use*, or an API key. A small model for triage, a large one for answers and reviews. | Respects your subscriptions without betting the project on a policy grey area. Open-source users can bring their own key. |
| Hosting | **A machine at home** (always-on PC, Mac mini or Raspberry Pi 5) via Docker | YouTube blocks cloud IPs. It's free, and your data stays home. A $5 VPS is the fallback. |
| Public URL for MCP | **Cloudflare Tunnel** | Free HTTPS with no port forwarding. Claude.ai connectors require public HTTPS. |
| Collections in Discord | **Forum channels with tags** for libraries (videos, quotes, projects, gifts-per-person). **Text channels** for logs and chat. | Forums give native browsable lists with tag filters on mobile. |
| Interaction style | **Reactions and buttons, not slash commands.** Corrections by replying in plain English ("no, that's for Mom"). | It's the "no commands" goal. Slash commands still exist as power-user extras. |

### Proposed server layout (the architect will tailor it to you)
```
📥 INBOX        #inbox (drop anything here, or anywhere)
🧠 ME (private)  #journal · #skin · #health · #relationship      ← per-person, only you + bot
🧠 PARTNER (private)  same shape, only her + bot
📚 LIBRARY      #videos (forum: youtube/instagram + topic tags) · #quotes · #reading
🎁 PEOPLE       #gift-ideas (forum: one post per person, living list pinned)
📅 PLAN         #this-week (bot-maintained schedule) · #reminders · #projects (forum)
🏠 SHARED       #us (shared plans, dates, groceries) · #general
🤖 COMMONPLACE  #ask · #weekly-review · #bot-log (what it filed, undo buttons)
```

### Data model (first cut)
- `messages`: every Discord message (ids, author, channel, content, attachments, timestamps, **permalink**)
- `entries`: the filed meaning of a message: `type`, `collection`, `title`, `summary`, `fields` (JSON), `tags`, `visibility` (private:user / shared), `confidence`
- `links`: url, platform, transcript, summary, status
- `lists` + `list_items`: living lists (gift ideas per person, watchlist, products to try)
- `metrics`: user, metric (skin_score, sleep, …), value, timestamp → charts
- `reminders`: user, due_at, recurrence rule, text, source message
- `people`: name, birthday, notes (gifts, friends)
- `snapshots`: server-structure backups for undo

---

## 3. Build phases

### Phase 0: Feel it tonight (no code, about 30 min)
Use Anthropic's official Discord channel plugin on your Claude subscription:
1. Create a Discord bot (Developer Portal → enable **Message Content Intent**) and invite it to your server.
2. In Claude Code: `/plugin install discord@claude-plugins-official` → `/discord:configure <token>`.
3. Run `claude --channels plugin:discord@claude-plugins-official` in a folder that has a `CLAUDE.md` describing your channels and filing rules.
4. `/discord:access group add <#inbox id> --no-mention`, plus any other channels.

It's a real taste of "post → AI files and replies". Limits: it runs only while that terminal is open, keeps no database, has no scheduler, and can't build channels. Phase 1 fixes those.

### Phase 1: The core bot (week 1–2) ← **MVP**
- [ ] Repo scaffold: TypeScript, discord.js, SQLite, Docker, `.env` config, tests.
- [ ] Ingest every message, edit and delete. **Backfill all history** on first run.
- [ ] Triage pipeline: classify → file → react, with buttons when unsure and natural-language corrections.
- [ ] `#bot-log` with undo.
- [ ] Q&A: answers in `#ask`, DMs, or when you @ it anywhere, **always with jump links**, respecting privacy.
- [ ] Server architect v1: propose a layout from your existing channels and history → preview → approve → create categories, channels, forums and tags, and permissions.
- [ ] Privacy enforcement and tests.
- [ ] Classifier eval set (label ~200 of your real messages) plus an accuracy report.

### Phase 2: Link intelligence and living lists (week 3)
- [ ] YouTube: transcript → "no jargon" summary card → forum post with tags.
- [ ] Instagram reels: yt-dlp (cookies) for caption and audio → local Whisper → summary. Falls back to caption-only.
- [ ] Articles: readable text extraction → summary. Archive the page against link rot.
- [ ] Living lists: pinned, bot-edited list messages plus forum posts per person or project.
- [ ] Skin and health: structured extraction (products, score, notes, photo attachments).

### Phase 3: Planning (week 4)
- [ ] Reminders from plain language, including recurring ones ("every Sunday 8pm").
- [ ] Google Calendar (per-user OAuth): propose events from messages. A `#this-week` view kept up to date.
- [ ] **Weekly review**, posted automatically: summary, charts (rendered PNG), open loops, birthdays + gift ideas, suggestions.
- [ ] Nightly consolidation: link related ideas, merge duplicates, resurface forgotten items (the "decay" idea from agent-second-brain).

### Phase 4: Talk to it from anywhere (week 5)
- [ ] Commonplace **MCP server** (remote HTTPS + auth token): `search`, `get_entry`, `log_conversation`, `add_entry`, `export_brief`.
- [ ] Add it as a custom connector in Claude.ai (works on Pro). Test "log this conversation to Commonplace".
- [ ] ChatGPT: a connector if your plan allows write actions. Otherwise share sheet or paste → `#inbox`, and the bot recognizes it as an AI conversation and summarizes it.
- [ ] Markdown vault export (Obsidian-compatible) plus `export_brief` for project briefs.

### Phase 5: Polish and showcase (week 6+)
- [ ] Gardener: monthly structure suggestions (unused channels, emerging topics → new forum tags).
- [ ] Setup wizard for new servers (open-source users). Docker one-liner.
- [ ] README, demo video, architecture diagram, blog post, LinkedIn launch.
- [ ] Optional: Instagram saved-collection sync (Instaloader), with a clear account-risk warning.
- [ ] Optional: voice notes (Discord voice messages → Whisper → filed).

---

## 4. Risks and how we handle them
| Risk | Mitigation |
|---|---|
| Subscription-auth terms change or disallow SDK use | Swappable brain. An API-key mode with a cheap triage model and a spending cap. Phase 0 uses the officially supported Channels path. |
| Instagram or YouTube scraping breaks | Caption- or title-only fallback. Keep yt-dlp updated. Run at home to avoid IP blocks. |
| AI files something wrong | Reaction feedback, one-tap fix, `#bot-log` undo, and corrections fed back as examples. Accuracy is measured by evals. |
| Server architect wrecks the server | Always preview → approve. Snapshot before changes. Never deletes messages. Content is moved by re-posting with links. |
| Partner privacy | Visibility tags enforced in code. Automated leak tests. Private-by-default for journal, relationship and health. |
| Home machine goes offline | Docker restart policy. Health ping to your DMs. Messages are backfilled when it comes back. |

## 5. Decisions needed from you
1. **Where will it run?** An always-on home computer (which OS?), a Raspberry Pi you'd buy, or a small cloud VPS?
2. **Which AI plans do you have?** Claude Pro, Max or Ultra? ChatGPT Plus, Pro or Business? Are you OK adding a capped API key (likely a few $/month) for the always-on sorting?
3. **Privacy with your partner:** should she get her own private category, with shared spaces for "us"?
4. **Phone:** iPhone or Android? This affects the share-sheet flow.
5. **Bot name and personality.**
