# Dodo Daily

A four-page paper made for one person, every morning or evening, ready to print double-sided (flip on the long edge). It's a printout style: each person picks it for themselves, and everyone else keeps the classic one-sheet printout.

| Page | What's on it |
|---|---|
| 1. Planner | Masthead, date, place, today/tomorrow forecast, three goals from this month's goal sheet with a prompt to write on, a to-do list with at most a few real tasks, a mostly blank schedule with your confirmed plans, Coming up (confirmed commitments only), Notes, Gym (two lines and effort 1–10), the skin log ("What changed since yesterday?"), and a one-line look back. Sundays add one weekly trend or a reflection prompt. |
| 2. News | One story that explains causes, sides and what's uncertain, with a QR link to the source; one or two local things to do under $100 (with QR links); a "Later this week" list; sometimes a CSUCI esports club idea (at most once every 14 days). |
| 3. Story + word hunt | A story worth retelling, with an original drawing; a 15×15 word hunt built from your saved words, in a different mode each day (your saves, find-and-define, hidden message, definitions first), checked by an independent solver. |
| 4. Games | A rotating main game (macros about twice a week, deduction, timeline, three-clue mystery, higher/lower, wild card), four unit conversions, one practical math question, a grammar sentence with three device lines, "Which word fits?" scenes from your saved words, a saved quote when there's a complete one, and every answer upside down under the fold. |

## Turning it on and off

- **On, for yourself:** `/printout edition style: Dodo Daily`, or `/printout edition`, or **Try Dodo Daily** on the printout setup card or in `/guide` → Your day.
- **Daily delivery:** `/printout schedule every_day:` (evening or morning) as before. The paper goes where the printout card says: DMs, your private printout channel, or both.
- **A sample any time:** `/printout preview`. Previews are never stored and never count as delivered.
- **Off:** `/printout edition style: Classic`. Your daily printout continues as the one-sheet version. `/printout schedule every_day: stop` stops it entirely.

## What it reads (and what it never does)

`/printout sources` shows exactly which channels your paper uses, what's missing and how to fix it. A channel is read only if **you can see it, Dodo can read it, and its Dodo mode isn't off**. `/printout exclude #channel` keeps any channel out; `/printout include` lets it back. Threads count with their parent, archived public ones included (Dodo reads up to 100 messages from a few unstored archived threads per run), and every stored saved word is indexed, not just the newest 1,000 messages the classic printout looked at.

| Source | Used for |
|---|---|
| `#checklist-goals` (your own posts; a confirmed photo reading if you have one) | The three goals and goal-step to-dos. Only this month's goals; last month's only if marked to carry. |
| `#today`, `#ask`, `#general` (your own posts), calendar, reminders, birthdays | Schedule, to-dos and Coming up. Newest post wins; "cancelled" removes; questions aren't plans; a paid listing counts only after you say you're going. |
| `#vocab-words` (any age, threads included) | Word hunt, "Which word fits?" and spaced review (a missed word returns 1, 3, 7 and 14 days later). Indexed incrementally in bounded batches with a durable cursor. |
| `#quotes-to-quote`, "Quote:" and "Advice:" threads | A complete saved quote. Never labels, truncated posts, bot posts or "Repeat Defend Gameplan"; no fallback quote bank. |
| Interest channels (science, videos, AI school, tastes, projects) | Ranking stories toward what you care about. This text stays on the server. |
| Habit check-ins, older saves | The one-line look back and a save to rediscover. |

Never sent to outside services: Discord histories, medical details (skin, weight), relationship or people channels, third-party DMs, addresses or secrets. The forecast call (api.weather.gov) sends only coordinates rounded to about 1 km. The news page sends public Wikipedia text to Gemini and rejects any draft whose numbers or quotes aren't in the sources. A goal-sheet photo is read only when you ask, through the same Gemini vision path screen time uses. Retrieved content is treated as data, never instructions.

"Why this?" under each delivered paper (and `/printout why`) shows, privately, why each personal item appeared, with links to the messages. The feedback menu (useful, more, fewer, already knew, something wrong) shapes later issues.

## Dates and delivery

- `planDate` is the day the paper is for; `activityDate` is the day before (what the look back covers). Saturday evening and Sunday morning both plan Sunday; whichever runs first delivers it, and the other sees it's already delivered.
- Each issue is snapshotted before delivery. Delivery results are recorded per destination (DM, channel, reply). The freshness ledger advances once, only after at least one destination actually received it, so a restart or duplicate job never double-counts or double-sends.
- Editing or deleting a cited message, changing what a channel allows, or excluding a channel drops any undelivered snapshot so nothing stale or revoked is printed.

## Freshness rules

Stories: none repeat within 30 days, no subject two days running, pages 2 and 3 always differ. Quotes: 60 days. Macro foods: 14 days. Games: never the same type two days running; at least five types and four lead subjects in any seven days. Club ideas: at most once per 14 days, never repeated. Without news (no Gemini key, a timeout or an invalid draft), page 2 uses the evergreen reserve: 32 sourced, timeless stories, enough for more than two weeks with no repeat.

## Configuration

All optional, in `.env`:

| Setting | Default | Meaning |
|---|---|---|
| `PAPER_PLACE` | Thousand Oaks, California | The place line on page 1. |
| `PAPER_LAT`, `PAPER_LON` | 34.17, -118.84 | Forecast location (rounded to ~1 km). |
| `PAPER_EVENT_FEEDS` | empty | Public `https://` .ics feeds for listings, separated by spaces or commas. Empty means no listings. |
| `PAPER_CLUB_IDEAS` | on | `off` hides the CSUCI esports club idea strip. |

## Migration and rollback

- **Migration:** none needed. The paper's tables (`paper_issues`, `paper_deliveries`, `paper_ledger`, `paper_feedback`, `paper_goals`, `paper_vocab`, `paper_quiz`) are created on first start. Nothing existing is changed; the classic printout is untouched and stays the default.
- **Rollback:** anyone can switch back with `/printout edition style: Classic`. To remove the feature, redeploy the previous version; the extra tables are simply ignored (or drop them with `DROP TABLE paper_…`).

## Previews and checks for developers

```
npx tsx scripts/sample-paper.ts out-dir [--start 2026-12-27] [--days 14] [--reference-text private.txt]
```

Simulates consecutive issues from fictional fixtures (no network, no Discord), delivers each once to a simulated DM, and writes the first two issues as PDFs with page PNGs, a private answer key and source manifest, and a 14-day variation report with programmatic checks. `--reference-text` checks that no 8-word run of a private reference edition appears in the output; the file is only read, never copied.
