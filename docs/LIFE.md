# Life systems and the gardener

Dodo organizes your whole life, not just your saves. Everything lives in one of **seven life areas** plus two hubs, and **52 small systems** keep each area running. Most systems take a tap a day or a few minutes a season. The bot does the remembering.

## The areas

| Category | Chart name | What lives here | Starter channel |
|---|---|---|---|
| 🧭 HQ | (hub) | Drop things, check in, ask | #inbox, #today, #ask |
| 🎯 Goals | (hub) | Where you're headed, the life you want | #goals |
| 💪 Body | Physical Health | Sleep, food, movement, skin, checkups | #health |
| 💛 Heart | Emotions | Moods, music that moves you, faith | #mood |
| 🧠 Mind | Mind | Learning, quotes, reading, decisions | #learning |
| 👥 People | Relationships | Birthdays, gifts, what people like, us | #people |
| 💼 Work | Career | Jobs, school, projects, weekly wins | #projects |
| 💵 Money | Money | Budget, bills, subscriptions, saving | #money |
| 🏠 Home | Environment | Tidy spaces, wardrobe, packing, digital clutter | #home |
| 🔒 *Name* | | Each person's private journal (save-only, never sent to the AI) | #*name*-journal |
| 🗄️ Archive | | Quiet channels, still there and still searchable | |

Every saved message is filed into a bucket (gifts, skin, meals, faith, wins, money…), and every bucket belongs to one area. Personal channels stay personal: when you and your partner each have a channel for the same thing, the bot files your posts in yours.

## The gardener

`/server plan` shows how it would organize the server. **Nothing changes until you tap _Do it_.**

- **Sorts** every channel into its area from its name (`skin-track` → Body, `prayers` → Heart, `vocab-words` → Mind). If the name doesn't say, it looks at the category name (`sam school s.26` → Work), then asks the AI using **only the channel's name**, never its messages. It doesn't ask about save-only or private channels.
- **Archives** channels with no messages in 60 days (`QUIET_DAYS`) by moving them to 🗄️ Archive. It never deletes them. Every area keeps at least one channel. Prefer to keep them? Tap **Do it, but don't archive**.
- **Brings back** an archived channel that gets used again.
- **Fills gaps**: an area with no channel gets one starter channel, HQ gets #today and #ask, and each person gets a private journal if they have no private channel.
- **Renames** only when two people's channels would sit side by side with the same name (`life-goals` → `life-goals-sam` and `life-goals-alex`).
- **Respects your own categories.** A category you made where most channels already belong to one area (say *Fitness Stuff* with #workouts and #sleep) becomes that area's home, keeping its name, instead of a new 💪 Body appearing beside it. A category built around something else (*Start Here*, *Esports Lounge*, a game, a club) is left exactly as it is. Catch-alls like *Other* or *Text Channels* are sorted as usual.
- **Keeps your order.** Categories stay in the order you put them; new area categories slot in after the last area that was already there. Inside a category, channels that were already there keep their order and new arrivals go underneath (a new #inbox, #today or #ask goes on top). `/server optimize` still puts your busiest areas on top, because that's what it's for.
- **Removes** old categories once they're empty.
- **Never changes who can see a channel.** Moving keeps each channel's permissions exactly as they were, and private channels go to their owner's 🔒 category.
- **Undo**: tap **Undo** under the result, or `/server undo`. Channels go back where they were with their old names. Removed categories come back. New channels that nobody used are removed.
- **Monthly**: on the 1st, if it has ideas, it says so in #today with a **Show me** button.

The bot needs **Manage Channels** and **Manage Roles** (to make the private categories). See [SETUP.md](SETUP.md), step 1.

## Doing only part of it

Under every `/server plan` and `/server optimize` preview there are two menus:

- **What to change**: sort channels into areas, archive quiet channels, add missing channels, rename, remove empty categories, reorder, and (for `/server optimize`) fill topics and the server guide.
- **Which areas**: any of the life areas, plus everyone's 🔒 private categories.

The preview redraws as you pick, and the button becomes **Do just this**. Nothing outside your picks changes. Undo works the same.

## Building one thing: `/server build`

`/server build` adds just the channels one thing needs, and nothing else in the server changes:

- **HQ basics**: #inbox, #today, #ask, #reminders
- **Games**: a 🎮 Games category with #game-time, #looking-for-group, #clips and #game-notes. Tidy-ups leave this category alone.
- **Screen time**: #screen-time in Body. Any screenshot posted there is read as your daily screen time.
- **Birthdays and gifts**: #birthdays and #gift-ideas in People
- **Private journal**: your own 🔒 category with a journal that's never sent to the AI
- **Server guide**: #server-guide with the pinned map
- **Any life area** (Goals, Body, Heart, Mind, People, Work, Money, Home): that area's full set of channels

Channels you already have are skipped. Each new channel gets a topic and a short pinned intro. **Undo** (or `/server undo`) removes them again if nobody used them.

## The optimizer

`/server optimize` redesigns the server around the channels you actually use. It does everything the gardener does, plus:

- **Ranks your areas** by your messages from the last 90 days (or everyone's with `/server optimize for:everyone`, or when you've posted fewer than 20). The busiest areas move to the top, right under HQ, and the busiest channels go first inside each category.
- **Grows busy areas**: your three busiest areas get up to two channels each that they're missing (Work gets #wins, Body gets #meals, Mind gets #reading…). Each new channel gets a topic and a short pinned intro.
- **One clean style**: channel names become plain lowercase words with hyphens (`📚┃Quotes to Quote!` → `quotes-to-quote`); the category carries the emoji. A name is left alone if another channel already has the clean version.
- **Fills empty topics** with one plain line about what the channel holds. Topics you wrote are never touched.
- **#server-guide**: a pinned map of every public section and channel at the top of HQ, updated whenever the optimizer or gardener runs. Private 🔒 categories are left out of it.

Same rules as the gardener: a preview first, nothing changes until you tap **Redesign it**, who can see what never changes, and **Undo** (or `/server undo`) puts back names, places, order and topics, removes the guide and intros, and removes new channels nobody used.

## The steward: the same shape every week (`/server tidy`, `/server transfer`)

The gardener sorts by life area. The steward keeps **your** layout steady once it's how you like it. It never moves a channel into a different live category.

- **Every Sunday around 6 PM** (on by default, `/server tidy settings auto:false` to stop): inside each category, channels in active use (8+ messages in 30 days) move up and quiet ones sink, keeping their order otherwise. A channel with no message for 60 days (`quiet_days`) goes to 🗄️ Archive, as long as its category keeps one channel. An archived channel you use again goes back to the category it came from. Dodo DMs you what moved, with **Undo**.
- **Never moved:** channels pinned with `/server tidy pin`, Dodo's own channels (welcome, inbox, today, ask, recap, server guide, printouts), check-in log channels, private channels.
- **New channels get a look.** If a new channel repeats one you have (same words, synonyms like food/meals or gym/workouts, or a check-in that already logs elsewhere, like a new #weight when weight logs in #skin-track), Dodo posts in it: *Use #skin-track instead*, *Bring back #meals instead* (from the archive), or *Keep*. Anything already posted moves over. `/server tidy settings check_new:false` turns this off.
- **Archive weeding** (`/server tidy archive`, and a button in the Sunday DM): never-used archived channels, archived twins of a live channel, and nearly-empty ones quiet for 4+ months. Each is one tap: **Merge** (moves every message, then deletes) or **Delete**, each with a second "are you sure". "Keep the rest" stops it asking.
- **`/server transfer from to`** moves every message from a channel or thread into another, oldest first, as forwarded messages that keep their original date, under a "Moved here from #…" line. Threads come along as threads of the same name. Check-ins that logged in the old channel log in the new one, and their dated lines there ("12.18 weight 178.6 10:20am") are added to the chart. Then: **Delete**, **Archive** or **Keep** the old one.
- **`/checkin where`** points a check-in at a channel you already use. In a shared channel a line has to start with the check-in's name (an optional date first), so notes stay notes.

## Check-ins

Each person taps **Start all 52** (or **Start with 12 basics** ⭐) on the card in #today, or runs `/checkin life start`.

- **Morning (8:00, `MORNING_HOUR`)**: your daily morning habits, anything due today (weekly, monthly, quarterly, yearly), and the next **2 one-time setups**. One-time setups come 2 at a time until all are done or skipped.
- **Evening (21:00, `EVENING_HOUR`)**: evening habits (routine, sleep lock, tabs, home reset).
- Tap a button when it's done (tap again to undo). **⏭️ Skip** a setup that isn't for you right now. **📖 How** shows the steps. **📋 My board** shows all 52.
- Check-ins post in #today with a ping. `/checkin life checkins` switches to DMs or pauses them.
- **Sunday review** adds a scorecard for each person (systems running, check-offs this week, what's solid, what's slipping, the next setup) and birthdays in the next 30 days.

Some systems run themselves from what you post:
- **Birthdays**: "Mom's birthday is March 3" (or `/birthdays add`) → a ping a week before with the gift ideas you saved for her, and another on the day. `/birthdays` lists them.
- **Decision Journal**: anything filed as a decision gets a ⏳ and a reminder 3 months later: how did it turn out?
- **Mood Shift Playlist**: a low mood score ("mood 3/10") gets back up to 5 songs you saved in your mood channel.
- **Packing Checklist**: a trip in your plans gets the packing list. "packing list" shows it anytime, and "pack: sunglasses" adds to yours for good.
- **Gift Ideas, Reading Capture, Beautiful Life Doc, Friday Highlights**: posting in their channels counts as doing them.

Commands: `/checkin life board`, `/checkin life system <name or number>`, `/checkin life on <name>`, `/checkin life off <name>`, `/checkin life checkins`, `/checkin life start`.

## The 52 systems

⭐ = one of the 12 basics.

### 💪 Body (Physical Health)

| # | System | Rhythm | What it is | How Dodo runs it |
|---|---|---|---|---|
| 8 | 🥘 Weekly Meal Plan ⭐ | weekly, Sundays | Pick the week's meals once, shop once. | Shows up on its day |
| 9 | 🌙 Evening Routine ⭐ | daily, evening check-in | The same few steps every night so tomorrow starts easy. | Button in your check-in |
| 10 | 🩺 Health Appointments | yearly, January 10 | Book the yearly checkups in one sitting. | Shows up on its day |
| 13 | 🔒 Sleep Lock System | daily, evening check-in | A set bedtime, with the phone locked away. | Button in your check-in |
| 14 | 🛏️ Sleep Environment | one-time setup | Make the bedroom dark, cool and quiet. | Setup queue, 2 at a time |
| 15 | 🔄 Daily Reset Block | daily, morning check-in | A 15-minute pause mid-day to reset body and head. | Button in your check-in |
| 16 | 🏃 Minimum Viable Workout ⭐ | daily, morning check-in | The smallest workout you'll do even on bad days. | Button in your check-in |
| 17 | 💧 Hydration Autopilot ⭐ | daily, morning check-in | Drink water without having to think about it. | Button in your check-in |

### 💛 Heart (Emotions)

| # | System | Rhythm | What it is | How Dodo runs it |
|---|---|---|---|---|
| 18 | 🎶 Mood Shift Playlist | when needed | Songs that reliably lift you, ready for a low day. | A low mood score gets your saved songs back |
| 19 | 🩶 Grayscale Mode | one-time setup | A grey phone screen is far less tempting to scroll. | Setup queue, 2 at a time |
| 20 | 🌅 Beautiful Life Doc | ongoing | A living page describing the life you want. | Counts when you post (posting in #goals counts) |

### 🧠 Mind (Mind)

| # | System | Rhythm | What it is | How Dodo runs it |
|---|---|---|---|---|
| 21 | 📚 Reading Capture ⭐ | ongoing | Save the best lines and lessons from what you read and watch. | Counts when you post (posting in #quotes, #reading, #learning counts) |
| 22 | ⚖️ Decision Journal | when needed | Write down big choices and why, then see how they turned out. | Asks how it went 3 months later |
| 23 | 🧩 Offline Learning | weekly, Saturdays | One block a week of learning away from screens. | Shows up on its day |
| 24 | 🥗 Information Diet | one-time setup | Choose what news and feeds get your attention. | Setup queue, 2 at a time |
| 25 | 🔭 Annual Review | every 3 months, Jan, Apr, Jul, Oct 7th | Every 3 months, look back and set the next 3. | Shows up on its day |

### 👥 People (Relationships)

| # | System | Rhythm | What it is | How Dodo runs it |
|---|---|---|---|---|
| 1 | 🎂 Birthday Reminders ⭐ | every 3 months, Jan, Apr, Jul, Oct 3rd | Never miss a birthday. I keep everyone's date and ping you a week early. | Pings a week before and on the day, with your gift ideas |
| 11 | 🎁 Gift Ideas List ⭐ | ongoing | Save gift ideas the moment you hear them. | Counts when you post (posting in #gifts, #tastes counts) |
| 26 | 🙅 Elegant No Scripts | when needed | Kind, ready-made ways to say no. | Kicks in when it fits |
| 27 | 🍷 Date Night Menu | one-time setup | A ready list of date ideas, so no more "what do you want to do?" | Setup queue, 2 at a time |
| 28 | ☕ Saturdays Ritual | weekly, Saturdays | A small weekly tradition with people you love. | Shows up on its day |
| 29 | 🍝 Life Dinner ⭐ | monthly, on the 1st | A monthly dinner to talk about the big stuff together. | Shows up on its day |
| 30 | 🫶 Inner Circle | monthly, on the 15th | Check in with the 5-10 people who matter most. | Shows up on its day |

### 💼 Work (Career)

| # | System | Rhythm | What it is | How Dodo runs it |
|---|---|---|---|---|
| 3 | 🛡️ Focus Blocker | daily, morning check-in | Block distracting apps during your focus hours. | Button in your check-in |
| 4 | 📭 Inbox Cleanup | one-time setup | Get email to zero once, then keep it there. | Setup queue, 2 at a time |
| 31 | 🗓️ Calendar Scheduling | one-time setup | If it has a time, it goes on the calendar. | `/calendar connect`, then one-tap adds |
| 32 | 🪪 LinkedIn Refresh | yearly, March 1 | Update your profile once a year. | Shows up on its day |
| 33 | 🗺️ Ideal Week ⭐ | weekly, Sundays | Plan the shape of your week before it starts. | Shows up on its day |
| 34 | 📨 3-2-1-0 Inbox | daily, morning check-in | Check email at 3 set times, handle each in 2 minutes or put it on 1 list, end at 0. | Button in your check-in |
| 35 | ⌨️ Text Shortcuts | one-time setup | Type long things with a few letters. | Setup queue, 2 at a time |
| 36 | 📝 AI Meeting Notes | one-time setup | Let an app take meeting notes so you can listen. | Setup queue, 2 at a time |
| 37 | 📡 Reputation Radar | one-time setup | Know what people find when they search your name. | Setup queue, 2 at a time |
| 38 | 🏆 Friday Highlights ⭐ | weekly, Fridays | Write down 3 wins every Friday. | Shows up on its day (posting in #wins counts) |

### 💵 Money (Money)

| # | System | Rhythm | What it is | How Dodo runs it |
|---|---|---|---|---|
| 5 | 📊 Basic Budget ⭐ | weekly, Sundays | A 10-minute weekly look at money in and money out. | Shows up on its day |
| 6 | 🐖 Automated Savings | one-time setup | Savings move on payday, before you can spend them. | Setup queue, 2 at a time |
| 7 | 🧾 Bill Autopay | one-time setup | Every bill pays itself on time. | Setup queue, 2 at a time |
| 39 | 📈 Savings Autopilot | one-time setup | Long-term saving that runs on its own every month. | Setup queue, 2 at a time |
| 40 | 🗄️ Important Docs Vault | yearly, February 1 | One safe place for IDs, insurance and tax papers. | Shows up on its day |
| 41 | ✂️ Subscription Reset | every 3 months, Jan, Apr, Jul, Oct 10th | Every 3 months, cancel what you don't use. | Shows up on its day |
| 42 | 🧭 Money Map | yearly, January 3 | A once-a-year picture of everything you own and owe. | Shows up on its day |
| 43 | ✈️ Travel Rewards | one-time setup | Everyday spending earns trips, without debt. | Setup queue, 2 at a time |
| 44 | 🔍 Credit Check | every 3 months, Jan, Apr, Jul, Oct 15th | Check your credit report for mistakes or fraud. | Shows up on its day |

### 🏠 Home (Environment)

| # | System | Rhythm | What it is | How Dodo runs it |
|---|---|---|---|---|
| 2 | 🔑 Password Manager | one-time setup | One app remembers every password, so you only remember one. | Setup queue, 2 at a time |
| 12 | 🧳 Packing Checklist | when needed | One packing list you reuse, so you never forget the charger. | A trip in your plans gets the list; "pack: X" adds to it |
| 45 | 🖥️ Desktop Reset | weekly, Sundays | Clear your computer desktop and downloads once a week. | Shows up on its day |
| 46 | 🗂️ Tab Management | daily, evening check-in | Close every tab at the end of the day. | Button in your check-in |
| 47 | 🧹 Home Reset ⭐ | daily, evening check-in | A 10-minute tidy so the house resets every night. | Button in your check-in |
| 48 | 👕 Capsule Wardrobe | each season, Mar, Jun, Sep, Dec 1st | Fewer clothes you love, swapped each season. | Shows up on its day |
| 49 | 🏡 Everything Has a Home | one-time setup | Every item gets a spot: keys, chargers, mail. | Setup queue, 2 at a time |
| 50 | 🧰 Adulting Day | every 3 months, Jan, Apr, Jul, Oct 20th | One day each quarter for the boring stuff. | Shows up on its day |
| 51 | 🔦 Emergency Kit | one-time setup | A grab-and-go kit for power cuts and emergencies. | Setup queue, 2 at a time |
| 52 | 🛡️ Identity Protection | yearly, October 1 | Lock your identity so nobody can open accounts in your name. | Shows up on its day |


## Daily check-ins and the routines menu

The welcome channel ends with **Pick your routines**, a menu like picking roles in a game. Tap an emoji to add it: you get its role and a DM explaining what happens next. Tap it again to drop it. Handing the role out by hand in Server Settings works the same way.

| Emoji | Check-in | What I ask (by DM, once a day) | Logged in |
|---|---|---|---|
| ⚖️ | Weight | Your weight and what time you weighed in (8 AM) | #weight (💪 Body) |
| 😴 | Sleep | Hours slept and when you woke up (9 AM) | #sleep |
| 💧 | Water | Cups today (8 PM) | #water |
| 💊 | Meds & vitamins | Did you take them, and what time (10 AM) | #meds |
| 🏃 | Workout | What you did and for how long (7 PM) | #workouts |
| 🌤️ | Mood | 1 to 10 (9 PM) | #mood-log (💛 Heart) |
| 📓 | One line a day | One sentence about today (9:30 PM) | your DMs only |

Plus Dodo extras: 🌅 morning & evening habit check-ins, 📱 screen time, 🎮 game time, 🖨️ daily printout, 🎂 birthday reminders.

- **Log before I ask and I won't message you that day.** Reply to me (`182.4 at 7:10am`), say it by name in a DM (`weight 182.4`), post it in the check-in's channel, or `/checkin log`. Each log shows the change since last time, and a 7-day average.
- **One tap to answer.** The question comes with buttons: nine numbers around your last one for weight, sleep, water and your own number check-ins (182.4 → 181.6 … 183.2; the one you logged last is highlighted), 1 to 10 for mood, **Yes / Not today** for meds, and your last few workouts again for workout. Check-ins that ask when (weight, sleep, meds) follow with **Just now · 30 min ago · 1 hour ago · 2 hours ago · Other time**. **Type it**, **In an hour** and **Skip today** are always there. Your very first weigh-in is typed once, then it's buttons. The one-line journal stays typed on purpose.
- The welcome DM has **Log now** (the same buttons), **Change time** (a menu of half-hour slots, or type one), **Keep it in DMs** (nothing posted in the channel) and **Stop**.
- **Grows with you.** Once every check-in you have is logged 5 of the last 7 days, I DM you one more to add, at most once a week.
- **➕ Make your own.** Tap ➕ and I DM you five questions (name, emoji, what to ask, what kind of answer, what time). It becomes a role in the menu that anyone here can pick. `/checkin remove` takes it out again.
- **Channels go where you'd look.** A check-in's channel is made the first time someone turns it on: in its area's category, a category of yours whose name fits that area, or the category that already holds channels about it. An existing channel with the same name is used as is.
- `/checkin list` shows yours, `/checkin history` charts one, `/checkin time` changes when I ask. Each gets a line in your Sunday recap in #weekly-recap. `/server roles` (admins) posts the menu again or makes missing roles.

## 📆 Weekly recap

Every Sunday (the `REVIEW_DAY` / `REVIEW_HOUR` settings) Dodo posts one recap per person in **#weekly-recap**. No AI calls, and no streaks anywhere.

- **📈 Trends:** each check-in's week. Weight shows first → last weigh-in, the change, this week's average against last week's, a sparkline and days logged, with a line chart attached. Sleep, water and your own number check-ins look the same; mood shows its average, low and high; meds shows yes days and missed days.
- **🧭 Habits:** systems running, check-offs, what's solid (5+ of 7 days) and what's slipping.
- **📱 Screen time and 🎮 game time**, with a bar chart.
- **✅ Went well** and **🪫 What slipped:** check-ins logged 3 days or fewer, missed meds, habits under 3 of 7, screen time over your goal 3+ days or up 30+ minutes a day on last week.

The channel is made the first time it's needed, next to #weekly-review, and only the people who get a recap can see it. If anyone else can see it, screen time, game time and check-ins you keep in DMs are left out of your post (it says so) unless you run `/recap share on`.

`/recap now` posts yours any day. `/recap channel` (people who can manage channels) moves recaps somewhere else. `/guide` has a chapter for it.

