# Setting up Dodo

About 30 minutes for the basics. Costs $0 (your Google AI Pro plan covers the AI).

Basics:
1. Make the bot in Discord (5 min)
2. Get a Gemini key and switch on your AI Pro credits (5 min)
3. Put it on a free Google Cloud server (15 min)
4. Set up your iPhone so sharing a reel takes two taps (5 min)

Extras, whenever you want them:
5. Google Calendar (10 min)
6. Use Dodo from the Gemini app or Claude (10 min)

---

## 1. Make the bot in Discord

1. Go to <https://discord.com/developers/applications> → **New Application** → name it (e.g. "Dodo").
2. Left menu → **Bot**:
   - Optional: set the bot's icon and banner here.
   - Click **Reset Token** → **Yes, do it!** → **Copy**. This is your `DISCORD_TOKEN`. Discord shows it only once, and anyone with it controls the bot.
   - Scroll to **Privileged Gateway Intents** and turn on **both** **Server Members Intent** and **Message Content Intent**.
   - Optional: also turn on **Presence Intent** if anyone wants game time tracked (`/games on`). Without it Dodo starts fine and game time just waits.
   - Ignore the **Bot Permissions** checkboxes below them: they only build a number, and the invite link in step 4 already has it.
   - Click **Save Changes** in the bar at the bottom.
3. Left menu → **OAuth2** → copy the **Client ID**.
4. Open this link with your Client ID pasted in, pick your server, and approve:

   ```
   https://discord.com/oauth2/authorize?client_id=YOUR_CLIENT_ID&scope=bot+applications.commands&permissions=2252074960153680
   ```
   That permission number lets the bot read, reply, react, pin its lists, and organize channels when you approve a tidy-up. **Manage Roles** lets it make each person's private 🔒 category and the roles in the **Pick your routines** menu; it only ever hands out or takes back the roles it made, when someone taps the menu. It can't ban or kick.

   Already invited the bot with an older link? In Server Settings → Roles → the bot's role, turn on **Manage Channels** and **Manage Roles**.

## 2. Get a Gemini key and switch on your AI Pro credits

Your Gemini subscription (Google AI Pro) comes with **$10 a month of Gemini API credit**. The bot runs on that.

1. Go to <https://aistudio.google.com/apikey> and sign in with the Google account that has your Gemini plan.
2. **Create API key** → copy it. This is your `GEMINI_API_KEY`.
3. Turn on your monthly credit: go to <https://developers.google.com/profile> → **Benefits** → find the monthly **GenAI and Cloud credits** → **Activate**, and pick a billing account (a card is required).
4. Back in AI Studio, set up billing on the key's project. Google asks for a **$5 prepaid balance** before credits kick in. That $5 stays in your account and gets used up, not charged on top.
5. In AI Studio, open **Usage & limits** to see your daily limits, then copy them into `.env` (`GEMINI_FAST_PER_DAY` and the other limit lines).

Why bother with steps 3–4? Two reasons:
- **Privacy:** on the free tier, Google may use what you send to improve its products, and people may read it. On paid use (credits count), it doesn't.
- **Room:** paid limits are far higher than the free ones, so filing your whole history takes hours, not weeks.

Not ready for billing? Skip steps 3–4. The bot works on the free tier. Just keep private channels **save-only** (see "Privacy" below).

> Student plan? Check the Benefits page. If you don't see the monthly credit, your plan may not include it. Use the free tier for now.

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
   git clone https://github.com/cvree/Commonplace.git dodo && cd dodo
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
   sudo systemctl start dodo
   ```
   ```bash
   journalctl -u dodo -f
   ```
   You should see "Logged in as…" and then it saving your server's history. Press **Ctrl+C** to stop watching. The bot keeps running.

**Updates are automatic.** Every 5 minutes the server checks GitHub, and when something new is merged to main it pulls, builds and restarts Dodo by itself. If the new version doesn't build or keeps crashing, it puts the previous one back, so Dodo stays up. Dodo DMs the server owner what's new after each update (or that one was rolled back), and `/status` shows the version it's running and when it last checked.

To update by hand anyway: SSH in, `cd dodo`, then `bash deploy/update.sh`. To see what the update timer did: `journalctl -u dodo-update -n 50`. To turn automatic updates off: `sudo systemctl disable --now dodo-update.timer`.

## 4. iPhone: two-tap saving from Instagram, YouTube, TikTok, Safari

1. In Instagram (or any app), tap **Share** on a reel → scroll the app row → **More** → turn on **Discord** and drag it near the front.
2. Next time: **Share → Discord → pick #inbox (or #videos) → Send.**
3. A minute later, the bot replies with the gist and files it.

Tip: in Discord, long-press **#inbox** and favorite it, so it's always first in the share list.

---

## 5. Google Calendar (optional)

The bot uses a "robot" Google account to read your calendar and add events. You share your calendar with it, the same way you'd share with a friend.

1. In <https://console.cloud.google.com> (same project as the server): search **Google Calendar API** → **Enable**.
2. Search **Service accounts** → **Create service account** → name it `dodo` → **Done**.
3. Click it → **Keys** → **Add key** → **JSON**. A file downloads.
4. Copy the robot's email address (it ends in `iam.gserviceaccount.com`).
5. Put the key file on the server: in the SSH window, click the gear (⚙) → **Upload file**, then:
   ```bash
   mv ~/*.json ~/dodo/google-key.json && chmod 600 ~/dodo/google-key.json
   ```
6. `nano ~/dodo/.env` → set `GOOGLE_SERVICE_ACCOUNT_FILE=/home/YOUR_NAME/dodo/google-key.json` → `sudo systemctl restart dodo`.
7. **Each person**, in Google Calendar on a computer: ⚙ Settings → your calendar → **Share with specific people** → add the robot email → **Make changes to events**.
8. In Discord: `/calendar connect calendar_id:you@gmail.com`.

Then: say "dentist Thursday 3pm" and the bot offers a **📅 Add to Google Calendar** button. Your week shows up in the Sunday review and in answers only you can see (DMs).

## 6. Use Dodo from the Gemini app or Claude (optional)

Ask the Gemini app "what skincare stuff did I save this month?", or say "save this conversation to my Discord", and it happens.

1. In Google Cloud: **VM instances** → your VM → **Edit** → tick **Allow HTTP traffic** and **Allow HTTPS traffic** → **Save**.
2. Get your Discord user ID: Discord **Settings → Advanced → Developer Mode** on, then right-click your name → **Copy User ID**.
3. In the SSH window:
   ```bash
   cd ~/dodo && bash deploy/enable-connector.sh YOUR_DISCORD_USER_ID
   ```
4. It prints an address like `https://34-12-56-78.sslip.io/mcp/…`. **Keep it private.** Anyone with it can read what you can.
5. **Gemini:** on a computer, go to gemini.google.com → **Settings → Connected apps** → add a custom app → paste the address. It then works in the iPhone app too. Type **@Dodo** in a chat to use it.
6. **Claude (optional):** claude.ai → **Settings → Connectors → Add custom connector** → paste the same address.

What it can do: search your saved stuff, list recent saves, show what's coming up, save a summary of the chat to Discord, set a reminder. It sees what you can see in Discord, **except save-only channels**.

## First run in Discord

1. Dodo makes a read-only **#welcome-to-dodo** channel the first time it starts, with the FAQ and a **Start the guide** button. `/guide` walks each person through every feature and sets it up with them as they go (reminders, habits, birthdays, game time, screen time, calendar, daily printout), with Back, Skip and Finish later. New members get the button by DM. Deleted it? `/server welcome` brings it back.
2. Type `/server plan`. The bot shows how it would organize the server into life areas (💪 Body, 💛 Heart, 🧠 Mind, 👥 People, 💼 Work, 💵 Money, 🏠 Home, plus 🧭 HQ and 🎯 Goals). It sorts the channels you already have, puts quiet ones in an archive, and adds only what's missing. Nothing is deleted, and who can see each channel doesn't change. Tap **Do it**. Changed your mind? Tap **Undo**.
3. Each person taps **Start all 52** on the card in **#today** to turn on their life systems. Check-ins arrive every morning and evening. See [LIFE.md](LIFE.md).
4. Post anything, anywhere. Watch for the reaction (🎬 💬 🎁 🧴 ⏰ …). That means it's filed.
5. Ask in **#ask**, @mention the bot, or DM it: "what gift ideas do I have for mom?" Time words work: "what did I save last weekend?"

### Everyday controls (no commands needed)
| You want to… | Do this |
|---|---|
| Fix where something got filed | Reply to the bot's card: "no, this is for Alex" |
| Undo a filing | React ❌ to the card or your message |
| Get reminded | Just say it: "remind me to call grandma Sunday 5pm" |
| Snooze a reminder | Tap **+1 hour** or **Tomorrow** on it |
| Check off a habit | Tap it in your morning or evening check-in |
| Get your packing list | Post "packing list". Add to it with "pack: sunglasses" |
| Find something | Ask in #ask or DM the bot. Answers link to the original message. |

### Plain words (no commands needed)
Tell Dodo what you want in a DM, in #ask, by @-ing it, by starting with "dodo," or with `/dodo say:`. It runs the same thing the command would:

| Say | Runs |
|---|---|
| "print my paper", "print yesterday's paper" | `/printout now` |
| "send me my paper every morning", "stop the daily paper" | `/printout schedule` |
| "what did I eat yesterday", "macros for 12.19", "how much protein today" | `/macro` |
| "turn on screen time", "my screen time this week", "screen time goal 2h" | `/screentime` |
| "start tracking my games", "how long did I play this week", "game limit 90 minutes" | `/games` |
| "log weight 178.6 at 7am", "start a water check-in", "chart my weight", "my check-ins" | `/checkin` |
| "what did I do yesterday", "how was my week" | `/timeline`, `/recap now` |
| "my instagram saves", "search my saves for pasta" | `/saves` |
| "upcoming birthdays", "what's on my calendar this week" | `/birthdays list`, `/calendar week` |
| "tidy up the server", "organize the server" (admins) | `/server tidy now`, `/server plan` |
| "how do I fix a wrong filing?" | the FAQ |

In a channel other people can see, Dodo answers with a **Do it** button instead, so private things (food, screen time) stay private. Words that delete things ("forget my screen time", "undo the tidy") never run from plain words; use the command. Anything that isn't a request is a question, answered from what's saved, as before. When the free rules don't recognize an order-sounding message ("show…", "turn…", "set…"), one quick AI call decides; otherwise plain words cost no AI.

### The 14 commands
`/dodo` every feature as one-tap buttons, or `say:` anything · `/guide` the walkthrough (`step:` jumps to one part, `question:` asks how something works) · `/checkin` daily check-ins: `log`, `on`, `off`, `time`, `where`, `list`, `history`, `new`, `remove`, `chart` (graph your posted numbers), and `life` (your 52 systems: `board`, `start`, `system`, `guide`, `on`, `off`, `checkins`) · `/printout` `now`, `schedule`, `edition`, `preview`, `sources`, `why`, `exclude`, `include` · `/screentime` `on`, `guide`, `week`, `goal`, `off`, `forget` (only you see it) · `/games` `on`, `off`, `week`, `limit`, `forget` (only you see it) · `/macro 12.19` that day's food from your posts (no year = the most recent one) · `/timeline` your day in one view · `/recap` `now`, `share`, `channel`, and `review` (the server's weekly review) · `/birthdays` `add`, `list` · `/calendar` `connect`, `disconnect`, `week` · `/server` for people who can manage channels: `plan` (organize by life area), `undo`, `optimize`, `build`, `tidy` (`now`, `archive`, `pin`, `unpin`, `settings`), `transfer`, `mode`, `modes`, `welcome`, `roles` · `/saves` your Instagram saves library: import, folders, search (`find:`) · `/status` what's saved, AI left today, and a setup checklist.

Old names map like this: /setup and /garden → `/server plan` and `/server undo`; /optimize, /build, /tidy, /transfer, /mode, /modes, /welcome, /roles → `/server …`; /life → `/checkin life`; /chart → `/checkin chart`; /paper → `/printout`; /birthday → `/birthdays add`; /review → `/recap review`; /help → `/guide question:` or `/dodo say:`; /tour → `/guide`; /export → **Export** in `/dodo`.

### Things it picks up on its own
- **Photos:** a skin selfie, a screenshot of a quote, a product label. The bot looks at it and files it by what's in it.
- **Numbers:** "skin 6/10", "slept 7h", "mood 4/5", "2L water" get a 📈 and show up in `/checkin chart` and the Sunday review.

## Privacy

Each channel has a mode:

| Mode | Saved? | Searchable? | Sent to the AI? |
|---|---|---|---|
| 🧠 **full** (default) | yes | yes | yes |
| 🔐 **save-only** | yes | yes, by keyword | **never** |
| 🚫 **off** | no (and anything saved earlier is deleted) | no | no |

- Channels with names like *journal*, *diary*, *private*, *vent* start as **save-only**. Change any channel with `/server mode`.
- `/server plan` gives each person a private 🔒 journal only they (and the bot) can see.
- Tidying the server never changes who can see a channel. To guess where a channel goes, the AI sees only channel names, never messages, and never the names of save-only or private channels.
- **Answers never show something to someone who can't already see it.** If a match is in a channel the other person can't open, the bot DMs it to you instead of posting it.

## If something's off

| Problem | Fix |
|---|---|
| Log says "Dodo couldn't start" | It names the fix: a new bot token, or the two intents in step 1.2. Then `sudo systemctl restart dodo` |
| Log warns a Gemini model isn't available | Pick a current model name from <https://ai.google.dev/gemini-api/docs/models>, set `GEMINI_FAST_MODEL` / `GEMINI_SMART_MODEL` in `.env`, restart |
| Need to restore the database | A copy is saved every night in `data/backups` (last 7 days). `sudo systemctl stop dodo`, copy one over `data/dodo.db`, delete `data/dodo.db-wal` and `data/dodo.db-shm`, then start it again |
| Bot is online but ignores messages | Turn on **Message Content Intent** (step 1.2), then `sudo systemctl restart dodo` |
| "Used up today's AI budget" | Normal on heavy days on the free tier. Everything is saved and gets filed after midnight Pacific. Turning on your AI Pro credits (step 2) mostly ends this. |
| Gemini says it can't reach the connector | Check step 6.1 (HTTP/HTTPS boxes), then `sudo systemctl status caddy` |
| Calendar says it can't see your calendar | Share it with the robot email (step 5.7) with "Make changes to events" |
| Reels only get a short summary | Instagram often blocks servers. Optional: export Instagram cookies from a logged-in browser to a `cookies.txt` file on the server and set `YT_DLP_COOKIES=/home/you/dodo/cookies.txt`. Use a cookies file only from your own account, and know Instagram may flag automated access. |
| Lists don't pin | Give the bot's role **Pin Messages** in Server Settings → Roles |
| Tidy-up says some steps didn't work | Give the bot's role **Manage Channels** and **Manage Roles**, and drag it above other roles in Server Settings → Roles |
| Charts or the printout have empty boxes instead of words | Dodo's fonts live in `assets/fonts` and ship with the code. Run `bash deploy/update.sh` to pull them; if the folder is missing, `git status` will show why. |
| The printout's news section is empty | Wikipedia's free feed didn't answer; the puzzles still print. It tries again on the next printout. |
| Game time shows nothing | Turn on **Presence Intent** (step 1.2) and restart; `/status` shows whether it's on. Each person also needs Discord's **Settings → Activity Privacy → Share your detected activities** on, and `/games on`. |
| No check-ins | Did you tap **Start** in #today (or run `/checkin life start`)? Check-ins come at `MORNING_HOUR` and `EVENING_HOUR` in your `TIMEZONE`. |
