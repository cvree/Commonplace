# Setting up Commonplace

About 30 minutes, start to finish. Costs $0.

You'll do four things:
1. Make the bot in Discord (5 min)
2. Get a free Gemini key (2 min)
3. Put it on a free Google Cloud server (15 min)
4. Set up your iPhone so sharing a reel takes two taps (5 min)

---

## 1. Make the bot in Discord

1. Go to <https://discord.com/developers/applications> → **New Application** → name it (e.g. "Commonplace").
2. Left menu → **Bot**:
   - Click **Reset Token**, copy it, and keep it somewhere safe. This is your `DISCORD_TOKEN`. Anyone with it controls the bot.
   - Scroll to **Privileged Gateway Intents** and turn on **Server Members Intent** and **Message Content Intent**. Save.
3. Left menu → **OAuth2** → copy the **Client ID**.
4. Open this link with your Client ID pasted in, pick your server, and approve:

   ```
   https://discord.com/oauth2/authorize?client_id=YOUR_CLIENT_ID&scope=bot+applications.commands&permissions=2252074691718224
   ```
   That permission number lets the bot read, reply, react, pin its lists, and add channels when you run `/setup`. It can't ban, kick, or change roles.

## 2. Get a free Gemini key

1. Go to <https://aistudio.google.com/apikey> and sign in with your Google account.
2. **Create API key** → copy it. This is your `GEMINI_API_KEY`.
3. Check your free limits: in AI Studio, open **Usage & limits**. If the numbers differ from the defaults in `.env.example`, change them in your `.env` later.

> **Heads up:** on Google's free tier, Google may use what's sent to Gemini to improve its products, and people at Google may read some of it. That's why the bot has **save-only** channels (see "Privacy" below). Put anything truly private there.

## 3. Put it on a free Google Cloud server

Google gives everyone one small server for free, forever. You do need a card on file; you won't be charged if you stick to these settings.

1. Go to <https://console.cloud.google.com>, create a project, and turn on billing (needs a card).
2. Search **Compute Engine** → **VM instances** → **Create instance**:
   - **Region:** `us-west1`, `us-central1`, or `us-east1` (only these are free)
   - **Machine type:** `e2-micro`
   - **Boot disk:** Debian 12, **Standard persistent disk**, 30 GB
   - Click **Create**.
3. When it's running, click **SSH**. A terminal opens in your browser. Paste these, one at a time:

   ```bash
   sudo apt-get update && sudo apt-get install -y git
   ```
   ```bash
   git clone https://github.com/cvree/commonplace.git && cd commonplace
   ```
   ```bash
   bash deploy/install.sh
   ```
4. Add your keys:
   ```bash
   nano .env
   ```
   Paste `DISCORD_TOKEN` and `GEMINI_API_KEY`, and set `TIMEZONE` (e.g. `America/Los_Angeles`). Save with **Ctrl+O**, **Enter**, then exit with **Ctrl+X**.
5. Start it:
   ```bash
   sudo systemctl start commonplace
   ```
   ```bash
   journalctl -u commonplace -f
   ```
   You should see "Logged in as…" and then it saving your server's history. Press **Ctrl+C** to stop watching. The bot keeps running.

**To update later:** SSH in, `cd commonplace`, then `bash deploy/update.sh`.

## 4. iPhone: two-tap saving from Instagram, YouTube, TikTok, Safari

1. In Instagram (or any app), tap **Share** on a reel → scroll the app row → **More** → turn on **Discord** and drag it near the front.
2. Next time: **Share → Discord → pick #inbox (or #videos) → Send.**
3. A minute later, the bot replies with the gist and files it.

Tip: in Discord, long-press **#inbox** and favorite it, so it's always first in the share list.

---

## First run in Discord

1. Type `/setup`. The bot shows the layout it would build. It reuses channels you already have and only adds what's missing. Tap **Build it**.
2. Post anything, anywhere. Watch for the reaction (🎬 💬 🎁 🧴 ⏰ …). That means it's filed.
3. Ask in **#ask**, @mention the bot, or DM it: "what gift ideas do I have for mom?"

### Everyday controls (no commands needed)
| You want to… | Do this |
|---|---|
| Fix where something got filed | Reply to the bot's card: "no, this is for Alex" |
| Undo a filing | React ❌ to the card or your message |
| Get reminded | Just say it: "remind me to call grandma Sunday 5pm" |
| Snooze a reminder | Tap **+1 hour** or **Tomorrow** on it |
| Find something | Ask in #ask or DM the bot. Answers link to the original message. |

### Optional commands
`/mode` choose what the bot does in a channel · `/modes` see all channels · `/review` weekly review now · `/status` what's saved and free AI left today · `/export` download everything you can see as a file for any AI

## Privacy

Each channel has a mode:

| Mode | Saved? | Searchable? | Sent to the AI? |
|---|---|---|---|
| 🧠 **full** (default) | yes | yes | yes |
| 🔐 **save-only** | yes | yes, by keyword | **never** |
| 🚫 **off** | no (and anything saved earlier is deleted) | no | no |

- Channels with names like *journal*, *diary*, *private*, *vent* start as **save-only**. Change any channel with `/mode`.
- `/setup` gives each person a private 🔒 journal only they (and the bot) can see.
- **Answers never show something to someone who can't already see it.** If a match is in a channel the other person can't open, the bot DMs it to you instead of posting it.

## If something's off

| Problem | Fix |
|---|---|
| Bot is online but ignores messages | Turn on **Message Content Intent** (step 1.2), then `sudo systemctl restart commonplace` |
| "Used up today's free AI budget" | Normal on heavy days. Everything is saved and gets filed after midnight Pacific. |
| Reels only get a short summary | Instagram often blocks servers. Optional: export Instagram cookies from a logged-in browser to a `cookies.txt` file on the server and set `YT_DLP_COOKIES=/home/you/commonplace/cookies.txt`. Use a cookies file only from your own account, and know Instagram may flag automated access. |
| Lists don't pin | Give the bot's role **Pin Messages** in Server Settings → Roles |
