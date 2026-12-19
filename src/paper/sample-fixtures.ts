// Fictional fixtures for previews, tests and the 14-day report. Every person, plan, quote source and event here is
// made up for testing (the events are marked as fixtures and point at example.org). Nothing in this file comes from
// the reader's real Discord or from the reference PDFs. Used only by scripts/sample-paper.ts and the tests.
import { addDays, weekdayOf } from "../life/schedule.js";
import { dayBounds } from "../timeline.js";
import { collectCommitments, type CalendarItem, type PostItem, type ReminderItem } from "./commitments.js";
import { issueDates, type IssueDates } from "./dates.js";
import { parseIcs } from "./events.js";
import { parseGoalSheet } from "./goals.js";
import type { PaperInputs, SavedSignal } from "./plan.js";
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
export function fixtureIcs(planDate: string): string {
  const day = (k: number) => addDays(planDate, k).replace(/-/g, "");
  const ev = (uid: string, d: string, start: string, end: string, summary: string, loc: string, desc: string, extra = "") =>
    `BEGIN:VEVENT\nUID:${uid}\nDTSTART;TZID=America/Los_Angeles:${d}T${start}\nDTEND;TZID=America/Los_Angeles:${d}T${end}\nSUMMARY:${summary}\nLOCATION:${loc}\nDESCRIPTION:${desc}\nURL:https://example.org/fixture/${uid}\n${extra}END:VEVENT`;
  const w = weekdayOf(planDate);
  return [
    "BEGIN:VCALENDAR",
    ev(`tidepool-${day(0)}`, day(0), "153000", "170000", "Low-tide tide pool walk (fixture)", "Fixture Point Tidepools, Ventura", "A naturalist-led look at anemones and sea stars at a minus tide. Free. Bring shoes that can get wet."),
    ev(`starparty-${day(1)}`, day(1), "190000", "213000", "Community star party (fixture)", "Fixture Observatory Lawn, Camarillo", "Volunteer astronomers set up telescopes on the Moon and Jupiter. Free; parking $5."),
    ev(`choir-${day(1)}`, day(1), "160000", "173000", "Winter choir concert (fixture)", "Fixture Chapel, Thousand Oaks", "A student choir sings songs from six countries. Tickets $15 in advance, $20 at the door."),
    ev(`council-${day(0)}`, day(0), "180000", "200000", "Planning commission meeting (fixture)", "Fixture City Hall, Oxnard", "Regular meeting. Agenda online."),
    ev(`gala-${day(1)}`, day(1), "180000", "220000", "Harbor gala dinner (fixture)", "Fixture Yacht Club, Ventura", "Four-course dinner. $185 per person."),
    ev(`market-${day(w === 6 ? 1 : 0)}`, day(w === 6 ? 1 : 0), "170000", "210000", "Night market with ramen stalls (fixture)", "Fixture Plaza, Oxnard", "Food stalls, live music and a lantern walk. Free entry; food sold separately.", w === 2 ? "STATUS:CANCELLED\n" : ""),
    ev(`5k-${day(1)}`, day(1), "074500", "100000", "Harbor 5K (fixture)", "Fixture Park, Port Hueneme", "Spectators free. Race entry $45; online registration closed. Sold out."),
    "END:VCALENDAR",
  ].join("\n");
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

export function fixturePosts(planDate: string): PostItem[] {
  const at = (d: string, h: number) => dayBounds(d, TZ).from + h * 3_600_000;
  const prev = addDays(planDate, -1);
  return [
    { id: "950000000000000401", channelId: "920000000000000040", authorId: READER, content: "climbing with Theo tomorrow 2pm", createdAt: at(addDays(prev, -1), 20) },
    { id: "950000000000000402", channelId: "920000000000000040", authorId: READER, content: "climbing with Theo moved to 4pm tomorrow", createdAt: at(prev, 9) },
    { id: "950000000000000403", channelId: "920000000000000041", authorId: READER, content: "is the potluck at 6 on Tuesday?", createdAt: at(prev, 10) },
    { id: "950000000000000404", channelId: "920000000000000040", authorId: READER, content: "Thursday 7pm board game night at Ines's", createdAt: at(prev, 11) },
    { id: "950000000000000405", channelId: "920000000000000040", authorId: READER, content: "board game night cancelled", createdAt: at(prev, 15) },
  ];
}

export function fixtureReminders(planDate: string): ReminderItem[] {
  const b = (d: string, h: number) => dayBounds(d, TZ).from + h * 3_600_000;
  return [
    { id: 1, text: "Return the library book", due_at: b(planDate, 9), status: "pending" },
    { id: 2, text: "Pay phone bill", due_at: b(addDays(planDate, 2), 12), status: "pending" },
    { id: 3, text: "Old done reminder", due_at: b(planDate, 8), status: "done" },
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
    club: { daysSinceLast: o.clubDaysSinceLast === undefined ? null : o.clubDaysSinceLast, usedIds: o.clubUsed ?? [], enabled: true },
    ledger: o.ledger,
    feedback: [],
    sampleNote: "Sample issue built from fictional fixture data · not a real day",
  };
  return { inputs, dates };
}
