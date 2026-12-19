// Fictional fixtures for previews, tests and the 14-day report. Every person, plan, quote source and event here is
// made up for testing (the events are marked as fixtures and point at example.org). Nothing in this file comes from
// the reader's real Discord or from the reference PDFs. Used only by scripts/sample-paper.ts and the tests.
import { addDays, weekdayOf } from "../life/schedule.js";
import { dayBounds } from "../timeline.js";
import { collectCommitments, type CalendarItem, type PostItem, type ReminderItem } from "./commitments.js";
import { issueDates, type IssueDates } from "./dates.js";
import { parseIcs } from "./events.js";
import { parseGoalSheet } from "./goals.js";
import { clubState, type PaperInputs, type SavedSignal } from "./plan.js";
import type { QuoteSource } from "./quotes.js";
import type { LedgerRow } from "./store.js";
import { termsFromPost, type Term } from "./vocab.js";
import { forecastStrip, type CachedForecast } from "./weather.js";

export const TZ = "America/Los_Angeles";
export const GUILD = "900000000000000001";
export const READER = "900000000000000002";

export const DECEMBER_SHEET = `December 2026
Big goals:
- Finish the R.G. book
- Graduation
    - order cap & gown by 12/30
- CSUCI biotechnology: research + networking
    - email Dr. Okafor's lab about spring
- Physical tech product prototype
- Make my room my own
- Gym: real effort, 4x a week
- Track skin
- Time with people
- Do things I care about
Reminders:
- drink water before coffee
- R.G. = book club pick`;

export const JANUARY_SHEET = `January 2027
Goals:
- Start spring lab rotation
- Read two chapters a week [?]
- Room: hang the shelves
- Gym: learn the deadlift properly
- Call Grandma Lupe every Sunday
- Sign up for the campus 5K by 1/20`;

/** Vocab posts: one recent channel post, one thread post older than the old 1,000-message window. */
export const VOCAB_POSTS: { id: string; channelId: string; content: string; createdAt: number }[] = [
  { id: "910000000000000101", channelId: "920000000000000010", content: "Zeigarnik effect: unfinished tasks stick in memory\nJevons paradox: efficiency gains raise total use", createdAt: Date.parse("2026-11-02T18:00:00Z") },
  { id: "910000000000000102", channelId: "920000000000000010", content: "Sesquipedalian\nKoan\napathetic: not interested or concerned", createdAt: Date.parse("2026-10-11T18:00:00Z") },
  { id: "910000000000000103", channelId: "920000000000000010", content: "equivocal: open to more than one reading; deliberately vague\nanecdotal: based on personal stories rather than data", createdAt: Date.parse("2026-12-05T18:00:00Z") },
  { id: "910000000000000104", channelId: "920000000000000011", content: "Halo effect: one good trait colors how we judge everything else\nsunk cost fallacy: sticking with something because of what you already spent", createdAt: Date.parse("2025-03-14T18:00:00Z") }, // in a thread, far beyond the old window
  { id: "910000000000000105", channelId: "920000000000000011", content: "Interoception: sensing your body's internal state\nexample: noticing your heartbeat before a presentation", createdAt: Date.parse("2025-02-01T18:00:00Z") },
  { id: "910000000000000106", channelId: "920000000000000010", content: "Laconic: using very few words\nserendipity: a happy accident", createdAt: Date.parse("2026-09-20T18:00:00Z") },
  { id: "910000000000000107", channelId: "920000000000000010", content: "Pygmalion effect: higher expectations lead to better performance", createdAt: Date.parse("2026-08-02T18:00:00Z") },
  { id: "910000000000000108", channelId: "920000000000000010", content: "candor: honest, direct speech\nequanimity: calm under pressure\npragmatic: focused on what works", createdAt: Date.parse("2026-07-14T18:00:00Z") },
  { id: "910000000000000109", channelId: "920000000000000010", content: "ephemeral: lasting a very short time\nmeticulous: careful about every detail\nambivalent: having mixed feelings", createdAt: Date.parse("2026-06-03T18:00:00Z") },
  { id: "910000000000000110", channelId: "920000000000000010", content: "ubiquitous: found everywhere\nmitigate: make less severe\nobfuscate: make deliberately unclear", createdAt: Date.parse("2026-05-21T18:00:00Z") },
  { id: "910000000000000111", channelId: "920000000000000011", content: "rapport: an easy, friendly connection\nhubris: dangerous overconfidence\ntenacious: refusing to give up", createdAt: Date.parse("2025-11-09T18:00:00Z") },
  { id: "910000000000000112", channelId: "920000000000000010", content: "reticent: reluctant to share thoughts\ngregarious: fond of company\nnuance: a subtle difference", createdAt: Date.parse("2026-04-30T18:00:00Z") },
  { id: "910000000000000113", channelId: "920000000000000010", content: "lucid: clear and easy to understand\ncomplacent: too satisfied to keep improving\nmomentum: force that keeps something moving", createdAt: Date.parse("2026-03-12T18:00:00Z") },
  { id: "910000000000000114", channelId: "920000000000000011", content: "Bystander effect: people help less when others are around\nproprioception: sensing where your body is in space", createdAt: Date.parse("2025-08-19T18:00:00Z") },
  { id: "910000000000000115", channelId: "920000000000000010", content: "catalyst: something that speeds up a change\nprocrastinate: put off doing something", createdAt: Date.parse("2026-02-08T18:00:00Z") },
  { id: "910000000000000116", channelId: "920000000000000010", content: "petrichor: the smell of rain on dry ground\nliminal: in between two states\nsonder: realizing strangers have full lives too", createdAt: Date.parse("2026-01-17T18:00:00Z") },
  { id: "910000000000000117", channelId: "920000000000000010", content: "quixotic: idealistic but impractical\nstoic: enduring hardship without complaint\nverbose: using more words than needed", createdAt: Date.parse("2025-12-01T18:00:00Z") },
];

export const QUOTE_POSTS: QuoteSource[] = [
  { id: "930000000000000201", channelId: "920000000000000020", place: "Gold", authorIsBot: false, content: "\"The important thing is not to stop questioning. Curiosity has its own reason for existing.\" — Albert Einstein", createdAt: Date.parse("2026-06-01T18:00:00Z") },
  { id: "930000000000000202", channelId: "920000000000000020", place: "quotes-to-quote", authorIsBot: false, content: "Repeat Defend Gameplan", createdAt: Date.parse("2026-07-01T18:00:00Z") },
  { id: "930000000000000203", channelId: "920000000000000020", place: "quotes-to-quote", authorIsBot: false, content: "The best way to predict the future is to…", createdAt: Date.parse("2026-07-02T18:00:00Z") },
  { id: "930000000000000204", channelId: "920000000000000021", place: "Advice: Grandma Lupe", authorIsBot: false, content: "Leave every kitchen cleaner than you found it, and every friend a little happier.", createdAt: Date.parse("2026-05-01T18:00:00Z") },
  { id: "930000000000000205", channelId: "920000000000000020", place: "quotes-to-quote", authorIsBot: true, content: "\"Small steps every day add up to big results.\" — Dodo", createdAt: Date.parse("2026-07-03T18:00:00Z") },
];

export const SIGNALS: SavedSignal[] = [
  { text: "Why octopus arms seem to think for themselves (video notes)", messageId: "940000000000000301", channelId: "920000000000000030", role: "science", createdAt: Date.parse("2026-10-12T18:00:00Z") },
  { text: "How noise cancelling actually works — want to build a tiny one", messageId: "940000000000000302", channelId: "920000000000000031", role: "physical-projects", createdAt: Date.parse("2026-11-20T18:00:00Z") },
  { text: "Tastes: tide pools, night markets, ramen, choir concerts", messageId: "940000000000000303", channelId: "920000000000000032", role: "tastes", createdAt: Date.parse("2026-09-01T18:00:00Z") },
  { text: "Memory techniques for exams: spaced repetition", messageId: "940000000000000304", channelId: "920000000000000033", role: "ai-school", createdAt: Date.parse("2026-11-28T18:00:00Z") },
];

/** A fixture event feed (iCalendar), relative to a plan date so every simulated day has something to judge. */
/** A rotating bank of fictional local events (example.org links, "Fixture" venues), two per calendar day. */
const EVENT_BANK: { slug: string; title: string; start: string; end: string; venue: string; desc: string }[] = [
  { slug: "tidepool", title: "Low-tide tide pool walk", start: "153000", end: "170000", venue: "Fixture Point Tidepools, Ventura", desc: "A naturalist-led look at anemones and sea stars at a minus tide. Free. Bring shoes that can get wet." },
  { slug: "starparty", title: "Community star party", start: "190000", end: "213000", venue: "Fixture Observatory Lawn, Camarillo", desc: "Volunteer astronomers set up telescopes on the Moon and Jupiter. Free; parking $5." },
  { slug: "choir", title: "Winter choir concert", start: "160000", end: "173000", venue: "Fixture Chapel, Thousand Oaks", desc: "A student choir sings songs from six countries. Tickets $15 in advance, $20 at the door." },
  { slug: "retro", title: "Retro game tournament night", start: "180000", end: "220000", venue: "Fixture Arcade Hall, Thousand Oaks", desc: "Bracket play on classic consoles, teams of two welcome. $10 entry; spectators free." },
  { slug: "boulder", title: "Beginner bouldering clinic", start: "100000", end: "120000", venue: "Fixture Climbing Gym, Newbury Park", desc: "Footwork, falling safely and reading a route. $25 including shoe rental." },
  { slug: "pottery", title: "Pottery wheel drop-in", start: "130000", end: "150000", venue: "Fixture Clay Studio, Ojai", desc: "Throw your first bowl with an instructor. $35, clay and firing included." },
  { slug: "shorts", title: "Indie film shorts night", start: "193000", end: "213000", venue: "Fixture Theater, Ventura", desc: "Eight short films by local students, with a Q&A after. Tickets $8." },
  { slug: "quakes", title: "Science café: how earthquakes are measured", start: "183000", end: "200000", venue: "Fixture Café, Camarillo", desc: "A seismologist explains magnitude, shaking maps and early warnings. Free; seating first come." },
  { slug: "cleanup", title: "Sunset beach cleanup", start: "153000", end: "170000", venue: "Fixture Beach, Oxnard", desc: "Gloves and bags provided; stay for the sunset. Free." },
  { slug: "boardgames", title: "Board game café open table", start: "180000", end: "220000", venue: "Fixture Game Café, Thousand Oaks", desc: "Hundreds of games and staff who teach them. $5 cover." },
  { slug: "jazz", title: "Jazz trio at the library", start: "140000", end: "153000", venue: "Fixture Library, Newbury Park", desc: "Standards and a few surprises in the reading room. Free." },
  { slug: "birding", title: "Birding walk at the wetlands", start: "080000", end: "100000", venue: "Fixture Wetlands, Oxnard", desc: "Look for herons, terns and the occasional osprey. Free; binoculars to borrow." },
  { slug: "robots", title: "Robotics club showcase", start: "170000", end: "190000", venue: "Fixture Makerspace, Camarillo", desc: "Student-built robots race, sort and draw. Free; try the controls." },
  { slug: "openmic", title: "Comedy open mic", start: "200000", end: "220000", venue: "Fixture Brewhouse, Ventura", desc: "Ten local comics, five minutes each. $10 cover." },
];

/** Fixture .ics: for each day from planDate to a week later, two bank events, plus edge cases the picker must reject. */
export function fixtureIcs(planDate: string): string {
  const ev = (uid: string, d: string, start: string, end: string, summary: string, loc: string, desc: string, extra = "") =>
    `BEGIN:VEVENT\nUID:${uid}\nDTSTART;TZID=America/Los_Angeles:${d}T${start}\nDTEND;TZID=America/Los_Angeles:${d}T${end}\nSUMMARY:${summary}\nLOCATION:${loc}\nDESCRIPTION:${desc}\nURL:https://example.org/fixture/${uid}\n${extra}END:VEVENT`;
  const out = ["BEGIN:VCALENDAR"];
  for (let k = 0; k <= 7; k++) {
    const date = addDays(planDate, k);
    const d = date.replace(/-/g, "");
    const n = Math.round(Date.parse(`${date}T12:00:00Z`) / 86_400_000);
    for (const j of [0, 1]) {
      const e = EVENT_BANK[(n * 2 + j * 7) % EVENT_BANK.length]!;
      out.push(ev(`${e.slug}-${d}`, d, e.start, e.end, e.title, e.venue, e.desc));
    }
    // Edge cases: too expensive, sold out, dull, and a Tuesday cancellation.
    if (k === 1) {
      out.push(ev(`gala-${d}`, d, "180000", "220000", "Harbor gala dinner", "Fixture Yacht Club, Ventura", "Four-course dinner. $185 per person."));
      out.push(ev(`5k-${d}`, d, "074500", "100000", "Harbor 5K", "Fixture Park, Port Hueneme", "Spectators free. Race entry $45; online registration closed. Sold out."));
    }
    if (k === 0) out.push(ev(`council-${d}`, d, "180000", "200000", "Planning commission meeting", "Fixture City Hall, Oxnard", "Regular meeting. Agenda online."));
    if (weekdayOf(date) === 2) out.push(ev(`market-${d}`, d, "170000", "210000", "Lantern night market", "Fixture Plaza, Oxnard", "Food stalls and a lantern walk. Free entry.", "STATUS:CANCELLED\n"));
  }
  out.push("END:VCALENDAR");
  return out.join("\n");
}

export function fixtureForecast(planDate: string, fetchedAt: number): CachedForecast {
  const p = (d: string, day: boolean, t: number, s: string, wind: string, pop: number) => ({ startTime: `${d}T${day ? "06" : "18"}:00:00-08:00`, isDaytime: day, temperature: t, temperatureUnit: "F", windSpeed: wind, shortForecast: s, probabilityOfPrecipitation: { value: pop } });
  const n = addDays(planDate, 1);
  const w = weekdayOf(planDate);
  return {
    fetchedAt,
    alerts: [],
    periods: [
      p(planDate, true, 66 + (w % 3) * 3, w % 2 ? "Partly Sunny" : "Sunny", w === 1 ? "10 to 25 mph" : "5 to 10 mph", w === 1 ? 10 : 0),
      p(planDate, false, 44 + (w % 2) * 3, "Clear", "5 mph", 0),
      p(n, true, 63 + (w % 4), w === 6 ? "Chance Showers" : "Mostly Sunny", "5 to 15 mph", w === 6 ? 40 : 5),
      p(n, false, 45, "Partly Cloudy", "5 mph", 0),
    ],
  };
}

export function fixtureCalendar(planDate: string): CalendarItem[] {
  const b = (d: string, h: number, m = 0) => dayBounds(d, TZ).from + (h * 60 + m) * 60_000;
  const mon = (() => {
    let d = planDate;
    while (weekdayOf(d) !== 1) d = addDays(d, 1);
    return d;
  })();
  return [
    { id: "cal-lab", summary: "Lab meeting, Bell Tower 2nd floor", start: b(mon, 10), end: b(mon, 11), allDay: false },
    { id: "cal-dinner", summary: "Dinner with Priya", start: b(addDays(mon, 1), 18, 30), end: b(addDays(mon, 1), 20), allDay: false },
    { id: "cal-move", summary: "Library closed (holiday)", start: Date.parse(`${addDays(planDate, 3)}T00:00:00Z`), end: Date.parse(`${addDays(planDate, 4)}T00:00:00Z`), allDay: true, day: addDays(planDate, 3) },
    { id: "cal-cancelled", summary: "Study group", start: b(addDays(planDate, 1), 15), end: b(addDays(planDate, 1), 16), allDay: false, cancelled: true },
  ];
}

/** Fixture posts in #today-style channels, on fixed dates so a simulated fortnight sees them come and go. */
export function fixturePosts(_planDate: string): PostItem[] {
  const at = (d: string, h: number) => dayBounds(d, TZ).from + h * 3_600_000;
  return [
    { id: "950000000000000401", channelId: "920000000000000040", authorId: READER, content: "climbing with Theo tomorrow 2pm", createdAt: at("2026-12-25", 20) },
    { id: "950000000000000402", channelId: "920000000000000040", authorId: READER, content: "climbing with Theo moved to 4pm tomorrow", createdAt: at("2026-12-26", 9) },
    { id: "950000000000000403", channelId: "920000000000000041", authorId: READER, content: "is the potluck at 6 on Tuesday?", createdAt: at("2026-12-26", 10) },
    { id: "950000000000000404", channelId: "920000000000000040", authorId: READER, content: "Thursday 7pm board game night at Ines's", createdAt: at("2026-12-26", 11) },
    { id: "950000000000000405", channelId: "920000000000000040", authorId: READER, content: "board game night cancelled", createdAt: at("2026-12-26", 15) },
    { id: "950000000000000406", channelId: "920000000000000040", authorId: READER, content: "study group monday 3pm in the library", createdAt: at("2027-01-01", 18) },
    { id: "950000000000000407", channelId: "920000000000000040", authorId: READER, content: "haircut friday 11am", createdAt: at("2027-01-05", 12) },
  ];
}

export function fixtureReminders(_planDate: string): ReminderItem[] {
  const b = (d: string, h: number) => dayBounds(d, TZ).from + h * 3_600_000;
  return [
    { id: 1, text: "Return the library book", due_at: b("2026-12-27", 9), status: "pending" },
    { id: 2, text: "Pay phone bill", due_at: b("2026-12-29", 12), status: "pending" },
    { id: 3, text: "Old done reminder", due_at: b("2026-12-27", 8), status: "done" },
    { id: 4, text: "Renew parking permit", due_at: b("2027-01-04", 10), status: "pending" },
    { id: 5, text: "Pick up prescription", due_at: b("2027-01-07", 17), status: "pending" },
  ];
}

export function fixtureVocab(): Term[] {
  const out: Term[] = [];
  for (const p of VOCAB_POSTS) for (const t of termsFromPost(p.content)) if (!out.some((o) => o.key === t.key)) out.push({ ...t, saved: true, messageId: p.id, channelId: p.channelId, createdAt: p.createdAt });
  return out;
}

export interface FixtureOptions {
  planDate: string;
  ledger: LedgerRow[];
  generatedAt?: number;
  sheetText?: string | null;
  withNews?: boolean;
  quizHistory?: { term_key: string; plan_date: string; result: string }[];
  accepted?: { id: string; title: string; start: number }[];
  extraCalendar?: CalendarItem[];
  clubDaysSinceLast?: number | null;
  clubUsed?: string[];
}

/** Inputs for one simulated issue, as the bot would assemble them, but from fixtures. */
export function fixtureInputs(o: FixtureOptions): { inputs: PaperInputs; dates: IssueDates } {
  const prevEvening = dayBounds(addDays(o.planDate, -1), TZ).from + 20 * 3_600_000; // the evening run before
  const dates = issueDates({ kind: "evening" }, TZ, o.generatedAt ?? prevEvening);
  if (dates.planDate !== o.planDate) throw new Error(`fixture dates mismatch ${dates.planDate} vs ${o.planDate}`);
  const sheetText = o.sheetText === undefined ? (o.planDate.slice(0, 7) === "2027-01" ? JANUARY_SHEET : DECEMBER_SHEET) : o.sheetText;
  const current = sheetText ? parseGoalSheet(sheetText, Number(o.planDate.slice(0, 4))) : null;
  const previous = o.planDate.slice(0, 7) === "2027-01" ? parseGoalSheet(DECEMBER_SHEET, 2026) : null;
  const commitments = collectCommitments({
    timeZone: TZ,
    planDate: o.planDate,
    horizonDays: 7,
    cutoff: dates.cutoff,
    calendar: [...fixtureCalendar(o.planDate), ...(o.extraCalendar ?? [])],
    reminders: fixtureReminders(o.planDate),
    birthdays: [{ name: "Maya", month: 1, day: 2 }],
    posts: fixturePosts(o.planDate),
    accepted: o.accepted ?? [],
  });
  const inputs: PaperInputs = {
    guildId: GUILD,
    userId: READER,
    dates,
    place: "Thousand Oaks, California",
    forecast: forecastStrip(fixtureForecast(o.planDate, dates.generatedAt - 3_600_000), o.planDate, addDays(o.planDate, 1), dates.generatedAt),
    goals: { current, previous, messageId: "960000000000000501", channelId: "920000000000000050" },
    commitments,
    habitSummary: { done: 3, total: 5, day: dates.activityDate },
    rediscovered: { title: "Kurzgesagt: what if you stopped sleeping", messageId: "970000000000000601", channelId: "920000000000000030", createdAt: Date.parse("2026-04-02T18:00:00Z") },
    weekTrend: dates.sunday ? "Workouts logged on 4 of 7 days this week, up from 2" : null,
    vocab: fixtureVocab(),
    quizHistory: o.quizHistory ?? [],
    quotes: QUOTE_POSTS,
    news: null,
    signals: SIGNALS,
    events: parseIcs(fixtureIcs(o.planDate), "fixture-feed.example.org", TZ),
    club: { ...clubState(o.ledger, o.planDate), ...(o.clubDaysSinceLast !== undefined ? { daysSinceLast: o.clubDaysSinceLast } : {}), ...(o.clubUsed ? { usedIds: o.clubUsed } : {}), enabled: true },
    ledger: o.ledger,
    feedback: [],
    sampleNote: "Sample issue built from fictional fixture data · not a real day",
  };
  return { inputs, dates };
}
