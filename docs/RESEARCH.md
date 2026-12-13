# Commonplace: research and landscape

_Researched December 2026. Facts marked **(verified)** were read from the source itself. Everything else comes from search summaries, vendor pages or general knowledge, so check it again before relying on it._

## 1. The short version

- **No existing tool does the whole job.** Some tools capture into Discord with AI sorting (reflex). Some summarize videos into a knowledge base (Recall, Readwise Reader). Some build Discord servers from a prompt (Discord Brewer, Rodyat). Some run an always-on agent on a Claude subscription (agent-second-brain). Nobody combines all of these inside Discord for a household.
- **Anthropic already ships an official Discord bridge for Claude Code (verified).** It's the `discord@claude-plugins-official` channel plugin. It can process *every* message in chosen channels (`--no-mention`) and runs on a Claude Pro/Max subscription. That makes a zero-code prototype possible tonight. See §3.
- **The one thing we must build ourselves** is the memory and structure layer: a database of everything you've posted, automatic lists, summarized links, reminders, calendar, weekly reviews, and a server that reorganizes itself. Nothing found does this.
- **Two hard external limits shape the design.** Instagram has no official API for saved posts, and YouTube blocks transcript fetching from cloud servers. The answers are to share into Discord from your phone instead of scraping Instagram, and to run the bot on a machine at home.

## 2. Open-source projects worth borrowing from

| Project | What it is | What to borrow | Caveats |
|---|---|---|---|
| **[smixs/agent-second-brain](https://github.com/smixs/agent-second-brain)** (MIT, ~527★) **(verified)** | Always-on second brain on Telegram. One long-lived Claude Code session (tmux + systemd) files voice and text into an Obsidian vault. | A nightly batch pass that turns the day's raw entries into typed, linked cards. Memory "decay" tiers (core → active → warm → cold → archive) that resurface old items. Reminders and cron jobs the agent schedules for itself from plain language. Plain markdown as the source of truth. | Telegram, not Discord. The tmux trick is tied to subscription billing. |
| **[reflex](https://github.com/devonjones/reflex)** (now exocortex-collective/reflex) **(verified)** | "Personal second brain with Discord capture and LLM classification." Python. | A cheap-first classifier cascade (local model, then cloud Claude/Gemini). A simple category set (person / project / idea / admin / inbox). Natural-language refiling ("move that idea into projects"). Daily 7am and weekly Sunday digests by DM. An auto-committed markdown export to git. | 0★, 48 commits, no license shown. Treat it as reference only and don't copy code. |
| **[bramses/commonplace-bot](https://github.com/bramses/commonplace-bot)** (~60★) **(verified)** | Discord commonplace book (discord.js + Supabase + OpenAI). | For each saved quote, generate and store a question about it, which makes later retrieval cheap and fun. `/wander` → `/delve` exploration through embedding neighbors. | Quote-only. Experimental. OpenAI. |
| **[felixsoderstrom/discord-indexer](https://github.com/felixsoderstrom/discord-indexer)** **(verified)** | Indexes Discord history into ChromaDB and answers questions in DMs, using a local LLM. | The pattern of answering from your whole message history, with retrieval. | Early, "in development". |
| **[Discord Brewer](https://github.com/AlphaSerpentis/Discord-Brewer)** | Generates roles, categories and channels from a prompt, and can reorganize existing ones. | The "describe it, preview, approve, build" flow for the server architect. | Java, OpenAI. |
| **Rodyat, ServoX, AiGuild, Guildwright** (hosted bots) | Build a whole server from a prompt. | **Show the full planned structure and ask for confirmation before building.** That's the UX to copy. | Closed source. Not verified. |
| **[Karakeep](https://github.com/karakeep-app/karakeep)** (formerly Hoarder, AGPL, ~10–27k★) | Self-hosted "bookmark everything" app with AI auto-tagging, full-page archiving and a REST API. | Archiving against link rot, an auto-tag taxonomy, and saving straight from a share sheet. | AGPL, so borrow ideas, not code, unless we stay AGPL-compatible. |
| **Discord MCP servers**: [atrumcore/discordmcp](https://github.com/atrumcore/discordmcp), `@chinchillaenterprises/mcp-discord` (45+ tools) | Let Claude read and send Discord messages through MCP. | A reference for the MCP tool surface (read, send, forum posts, manage channels). | Avoid any server that logs in as your *user account* (for example elyxlz/discord-mcp). That breaks Discord's terms. |
| **[instagram-archiver](https://pypi.org/project/instagram-archiver/)**, **[Instaloader](https://instaloader.github.io/)**, **yt-dlp** | Download Instagram posts, reels and *saved* collections (logged in, using cookies). | The optional "sync my saved folder" feature, and pulling reel audio and captions to summarize. | Unofficial. Instagram is the most fragile yt-dlp extractor. Risk of your account being flagged. |
| **[youtube-transcript-api](https://github.com/jdepoix/youtube-transcript-api)** | Fetches YouTube captions with no API key. | YouTube summaries. | **YouTube blocks most cloud IP addresses.** It works from a home network, or with a paid residential proxy. |

## 3. Anthropic's own building blocks (the strongest leverage)

### Claude Code Channels and the official Discord plugin (verified from the plugin source and docs)
- Install it with `/plugin install discord@claude-plugins-official`, then run `claude --channels plugin:discord@claude-plugins-official`.
- The bot forwards Discord messages into a running Claude Code session. Claude gets the tools `reply`, `react`, `edit_message`, `fetch_messages` (100 per call), `download_attachment`, `list_emojis` and `create_thread`.
- **Guild channels are opt-in per channel. `/discord:access group add <channelId> --no-mention` makes Claude see every message in that channel with no @mention needed.** That's exactly the "no commands" experience you want.
- Auth works with **Pro, Max and Ultra plans** (you opt in per session), or with a Console API key. This is the officially supported way to put Discord on your subscription.
- Limits: it's a research preview. It only works while the Claude Code session is running (run it in tmux or as a background service). The plugin has no database, no scheduler and no channel-management tools. Permission prompts pause the session unless you pre-approve tools.

**→ Use:** a no-code prototype tonight (Phase 0 in the plan), and later possibly a "deep work" mode next to the custom bot.

### Claude Agent SDK (TypeScript / Python)
- This is the same agent loop as Claude Code, but embedded in your own program. **Custom tools run in-process through `createSdkMcpServer` + `tool()`.** That's how the bot gives Claude abilities like "search my entries", "add to list" and "create reminder".
- **Billing policy (important):** Anthropic's legal page says subscription login (OAuth) is for "ordinary use of Claude Code and other native Anthropic applications". Developers *building products or services* with the Agent SDK should use an API key. Community guides show `claude setup-token` → `CLAUDE_CODE_OAUTH_TOKEN` working for *personal* SDK use, and one source says subscription plans now include a separate monthly Agent SDK allowance (since June 2026). **Unverified, so check [the legal page](https://code.claude.com/docs/en/legal-and-compliance) and the "Use the Claude Agent SDK with your Claude plan" support article before relying on it.**
- **Design consequence:** make the AI provider swappable. Use a subscription token for personal use where allowed, and an API key (cheap Haiku-class models for per-message sorting) for the always-on parts. It's also the clean answer for a public open-source release.

### MCP connectors (logging Claude and ChatGPT conversations to Discord)
- **Claude.ai / Claude Desktop / mobile:** custom connectors to a *remote* MCP server work on Free (1 connector), Pro, Max and higher. Claude connects from Anthropic's cloud, so the server needs a public HTTPS URL (a Cloudflare Tunnel works for free). Then "log this conversation to my server" becomes one sentence.
- **ChatGPT:** Developer Mode supports custom MCP connectors with write actions, but OpenAI's help center currently says **write access is for Business, Enterprise and Edu workspaces**. Earlier reports said Plus and Pro. Expect a fallback for ChatGPT Plus: the share sheet or paste into Discord, and the bot files it.

## 4. Competitors: what makes them strong

| Product | Strength to match or beat | Weakness to exploit |
|---|---|---|
| **Mem** | Capture with no organizing. AI surfaces related notes. | Weak at tasks and planning. A separate app you have to open. |
| **Saner.AI** | ADHD-friendly brain dumps turned into tasks and notes. Pulls in Gmail and Slack. | "It does not act." Closed. Another app. |
| **Recall** | One-click save of YouTube, articles, PDFs and podcasts, then an instant summary auto-linked into a knowledge graph you can chat with. | Free tier around 10 summaries a month. No household or partner sharing. No planning. |
| **Readwise Reader** | Best-in-class reading plus highlight resurfacing (spaced repetition). | Reading-centric. Not a life tracker. |
| **Glasp / Eightify** | Instant YouTube summaries in the browser. | Shallow. No memory. |
| **Limitless (formerly Rewind) / Screenpipe** | *Passive* capture: zero effort. | Privacy-heavy. No structure. Not shared. |
| **Notion AI / Obsidian + plugins** _(general knowledge)_ | Structured databases, views, linking, export. | You do all the organizing yourself. Friction on mobile. |
| **MEE6 / Carl-bot** _(general knowledge)_ | Polished Discord UX: reaction roles, reminders, moderation, dashboards. | No memory or understanding of what you post. |
| **Prompt-to-server bots** (Rodyat, Brewer) | Preview-then-build server setup. | One-shot. They never maintain or optimize afterward. |

**The gap Commonplace fills:** capture with zero friction, in an app you already live in (Discord, on phone and desktop). AI that **files, summarizes, reminds, plans and reorganizes** without commands. Shared with a partner, with real privacy boundaries. Every answer links back to the original message. All data exportable to any AI.

## 5. Constraints that change the design

1. **Instagram saved folders cannot be read officially.** Primary path: Instagram's share button → Discord → `#inbox`. That's two taps, uses Discord's native share sheet and needs no scraping. Optional later: an Instaloader or instagram-archiver sync of your saved collection, with an account-risk warning.
2. **YouTube transcripts are blocked from cloud IPs.** Run the bot at home (an always-on PC, Mac mini or Raspberry Pi), or pay for a transcript API or residential proxy.
3. **Discord bots can't search on Discord's servers in the old way.** The official plugin notes that `fetch_messages` is the only lookback. Discord's changelog lists a new *Search Guild Messages* endpoint (March 2026) that's worth evaluating. Either way, **we keep our own database** (SQLite with full-text search). That's also what makes charts, reviews and exports possible.
4. **Bot-created servers.** The "Create Guild" endpoint was historically limited to bots in fewer than 10 servers, and may have been removed (unverified). Design choice: **you create an empty server in 10 seconds and invite the bot, and the bot builds and maintains everything inside it.**
5. **Partner privacy.** Relationship notes and health logs must never leak into the other person's answers. Use per-person private categories, and enforce *in the bot* that answers only draw on channels the asker can see.

## Sources
- Claude Code Channels docs: https://code.claude.com/docs/en/channels
- Discord plugin listing: https://claude.com/es/marketplace/plugins/discord · setup guide: https://www.datacamp.com/tutorial/claude-code-channels
- Agent SDK custom tools: https://code.claude.com/docs/en/agent-sdk/custom-tools · overview: https://code.claude.com/docs/en/agent-sdk/overview
- Legal and compliance (auth policy): https://code.claude.com/docs/en/legal-and-compliance
- Subscription + SDK guide (community): https://dev.to/aviv_shaked/how-to-use-your-claude-promax-subscription-with-the-agent-sdk-python-typescript-4emi
- Policy coverage: https://winbuzzer.com/2026/02/19/anthropic-bans-claude-subscription-oauth-in-third-party-apps-xcxwbn/ · https://autonomee.ai/blog/claude-code-terms-of-service-explained/
- Claude custom connectors: https://support.claude.com/en/articles/11175166-get-started-with-custom-connectors-using-remote-mcp
- ChatGPT Developer Mode: https://developers.openai.com/api/docs/guides/developer-mode · https://help.openai.com/en/articles/12584461-developer-mode-and-full-mcp-connectors-in-chatgpt
- reflex: https://github.com/devonjones/reflex · agent-second-brain: https://github.com/smixs/agent-second-brain · commonplace-bot: https://github.com/bramses/commonplace-bot · discord-indexer: https://github.com/felixsoderstrom/discord-indexer
- Discord Brewer: https://github.com/AlphaSerpentis/Discord-Brewer · Rodyat: https://www.producthunt.com/products/rodyat-bot
- Discord MCP: https://github.com/atrumcore/discordmcp · https://mcpservers.org/servers/elyxlz/discord-mcp
- Karakeep: https://docs.karakeep.app/ · comparison: https://dev.to/royce_fabbd83cb268312e928/hoarder-vs-wallabag-vs-linkwarden-2026-47f9
- Recall vs Readwise: https://www.recall.it/compare/best-readwise-reader-alternatives · https://www.asianefficiency.com/productivity/readwise-reader-review/
- Second-brain landscape: https://screenpi.pe/blog/second-brain-ai-2026 · https://blog.saner.ai/10-best-mem-alternatives
- Instagram tools: https://pypi.org/project/instagram-archiver/ · https://instaloader.github.io/basic-usage.html · https://techearl.com/download-instagram-reel
- YouTube blocking: https://github.com/jdepoix/youtube-transcript-api · https://github.com/jdepoix/youtube-transcript-api/issues/593
- Discord forum posts and tags: https://docs.discord.com/developers/resources/channel · changelog: https://docs.discord.com/developers/change-log
- Hosting: https://space-node.net/blog/oracle-cloud-free-tier-discord-bot-hosting-2026 · https://findstack.com/resources/discord-bot-hosting
