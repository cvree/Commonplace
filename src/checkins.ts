// Daily check-ins: small things Dodo asks you about by DM once a day (weight, sleep, water, mood, meds…),
// logs into their own channel, and charts. Log before the ask comes and Dodo stays quiet that day.
// Everything here is pure or plain SQLite, so it's easy to test. routines.ts does the Discord side.
import type { DatabaseSync } from "node:sqlite";
import { collectionForChannel, collection as collectionOf, type AreaKey } from "./collections.js";
import { parseTime, localTime } from "./life/guides.js";
import { addDays } from "./life/schedule.js";

export type Kind = "number" | "scale" | "yesno" | "text";

export interface Tracker {
  id: string;
  name: string;
  emoji: string;
  /** What Dodo asks, as one plain sentence. */
  question: string;
  kind: Kind;
  /** For numbers: "lb", "cups", "h". Empty when it has none. */
  unit: string;
  /** Also ask what time it happened (weighed in, took meds, woke up). */
  askTime: boolean;
  /** How the time reads in the log: "weighed in", "taken", "woke up". */
  timeLabel: string;
  /** When to ask by default, "HH:MM" local. */
  at: string;
  area: AreaKey;
  /** The channel the log goes to. */
  channel: string;
  /** One plain line for the role picker. */
  blurb: string;
  /** Logs stay in DMs unless the person picks a channel. */
  privateByDefault?: boolean;
  builtin: boolean;
  createdBy?: string | null;
}

const t = (x: Omit<Tracker, "builtin">): Tracker => ({ ...x, builtin: true });

/** The check-ins anyone can pick. Custom ones people make live in the database. */
export const BUILTIN_TRACKERS: Tracker[] = [
  t({ id: "weight", name: "Weight", emoji: "⚖️", question: "What's your weight, and what time did you weigh in?", kind: "number", unit: "lb", askTime: true, timeLabel: "weighed in", at: "08:00", area: "body", channel: "weight", blurb: "Your weight and when you weighed in, charted over time" }),
  t({ id: "sleep", name: "Sleep", emoji: "😴", question: "How many hours did you sleep, and when did you wake up?", kind: "number", unit: "h", askTime: true, timeLabel: "woke up", at: "09:00", area: "body", channel: "sleep", blurb: "Hours slept and wake-up time" }),
  t({ id: "water", name: "Water", emoji: "💧", question: "How many cups of water today?", kind: "number", unit: "cups", askTime: false, timeLabel: "", at: "20:00", area: "body", channel: "water", blurb: "Cups of water a day" }),
  t({ id: "meds", name: "Meds & vitamins", emoji: "💊", question: "Did you take your meds and vitamins? What time?", kind: "yesno", unit: "", askTime: true, timeLabel: "taken", at: "10:00", area: "body", channel: "meds", blurb: "Did you take them, and what time" }),
  t({ id: "workout", name: "Workout", emoji: "🏃", question: "Did you move today? What did you do, and for how long?", kind: "text", unit: "", askTime: false, timeLabel: "", at: "19:00", area: "body", channel: "workouts", blurb: "What you did and for how long" }),
  t({ id: "mood", name: "Mood", emoji: "🌤️", question: "How was today, 1 to 10?", kind: "scale", unit: "/10", askTime: false, timeLabel: "", at: "21:00", area: "heart", channel: "mood-log", blurb: "A 1-10 for the day, so you can see the pattern" }),
  t({ id: "journal", name: "One line a day", emoji: "📓", question: "One line about today?", kind: "text", unit: "", askTime: false, timeLabel: "", at: "21:30", area: "heart", channel: "one-line-a-day", blurb: "One sentence a night. Stays in your DMs", privateByDefault: true }),
];

// ───────────────────────── reading answers ─────────────────────────

export interface Clock {
  hour: number;
  minute: number;
}

// "7am", "7:10 pm", "7:10a" (a bare a/p must touch the number, so "4 a day" isn't 4am), "at 19:30", "19:30", "noon".
const CLOCK_RE = /\b(?:at\s+)?(\d{1,2})(?::(\d{2}))?(?:\s*(am|pm|a\.m\.|p\.m\.)|(a|p))(?![a-z])|\bat\s+(\d{1,2}):(\d{2})\b|\b(\d{1,2}):(\d{2})\b|\b(noon|midnight)\b/i;

/** A clock time inside free text ("at 7:10am", "7am", "19:30"), and the text with it taken out. */
export function findClock(text: string): { clock: Clock; rest: string } | null {
  const m = text.match(CLOCK_RE);
  if (!m) return null;
  let raw: string;
  if (m[1]) raw = `${m[1]}${m[2] ? `:${m[2]}` : ""}${(m[3] ?? m[4]!).replace(/\./g, "")}`;
  else if (m[5]) raw = `${m[5]}:${m[6]}`;
  else if (m[7]) raw = `${m[7]}:${m[8]}`;
  else raw = m[9]!;
  const p = parseTime(raw);
  if (!p) return null;
  return { clock: { hour: p.hour, minute: p.minute }, rest: `${text.slice(0, m.index)} ${text.slice(m.index! + m[0].length)}`.replace(/\s+/g, " ").trim() };
}

export type Answer =
  | { ok: true; value: number | null; text: string | null; unit: string; clock: Clock | null }
  | { ok: false; why: string };

const YES = /^(y|yes|yep|yeah|yup|done|did|took|taken|ok|okay|✅|👍|true|sure|of course)\b/i;
const NO = /^(n|no|nope|nah|not yet|didn'?t|forgot|skip|❌|👎|false)\b/i;

/** Read a reply ("182.4 at 7:10am", "yes 9am", "7/10", "ran 3 miles") for one tracker. */
export function parseAnswer(tr: Tracker, input: string): Answer {
  const raw = input.trim();
  if (!raw) return { ok: false, why: "That was empty." };
  // Words naming the tracker at the start ("weight 182") are fine.
  const named = raw.replace(new RegExp(`^(${escape(tr.name)}|${escape(tr.id)})\\s*[:=-]?\\s*`, "i"), "");
  if (tr.kind === "text") {
    const found = tr.askTime ? findClock(named) : null;
    const text = (found?.rest || named).slice(0, 500);
    return { ok: true, value: null, text, unit: "", clock: found?.clock ?? null };
  }
  const found = findClock(named);
  const rest = found ? found.rest : named;
  if (tr.kind === "yesno") {
    const s = rest.replace(/^(i\s+)/i, "").trim();
    if (YES.test(s) || (!s && found)) return { ok: true, value: 1, text: null, unit: "", clock: found?.clock ?? null };
    if (NO.test(s)) return { ok: true, value: 0, text: null, unit: "", clock: null };
    return { ok: false, why: "Reply **yes** or **no** (and a time if you like, like `yes 9am`)." };
  }
  const num = rest.match(/-?\d+(?:[.,]\d+)?/);
  if (!num) {
    return { ok: false, why: tr.kind === "scale" ? "Send a number from 1 to 10." : `Send a number${tr.unit ? ` in ${tr.unit}` : ""}${tr.askTime ? ", and a time if you like (like `182.4 at 7am`)" : ""}.` };
  }
  const value = Number(num[0].replace(",", "."));
  if (tr.kind === "scale") {
    if (!Number.isFinite(value) || value < 0 || value > 10) return { ok: false, why: "Send a number from 1 to 10." };
    return { ok: true, value, text: null, unit: "/10", clock: found?.clock ?? null };
  }
  if (!Number.isFinite(value) || value < 0 || value > 100_000) return { ok: false, why: "That number looks off. Try again?" };
  // Someone who weighs in kg can say so once and it sticks to that log.
  const unitWord = rest.slice((num.index ?? 0) + num[0].length).trim().match(/^[a-z%/]+/i)?.[0]?.toLowerCase();
  const unit = unitWord && /^(kg|kgs|kilos?|lbs?|pounds?|st|oz|ml|l|cups?|glasses?|h|hrs?|hours?|min|mins|minutes?|steps?|mg|g|%)$/.test(unitWord) ? normUnit(unitWord) : tr.unit;
  return { ok: true, value, text: null, unit, clock: found?.clock ?? null };
}

function normUnit(u: string): string {
  if (/^kg|^kilo/.test(u)) return "kg";
  if (/^lb|^pound/.test(u)) return "lb";
  if (/^h/.test(u)) return "h";
  if (/^min/.test(u)) return "min";
  if (/^cup|^glass/.test(u)) return "cups";
  if (/^step/.test(u)) return "steps";
  return u;
}

function escape(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/** When it happened: the clock time on `day`, or now. A time well ahead of now means last night. */
export function takenAt(timeZone: string, day: string, clock: Clock | null, now: number): { day: string; at: number } {
  if (!clock) return { day, at: now };
  let at = localTime(timeZone, day, clock.hour, clock.minute);
  let d = day;
  if (at - now > 60 * 60_000) {
    d = addDays(day, -1);
    at = localTime(timeZone, d, clock.hour, clock.minute);
  }
  return { day: d, at };
}

/** "8:00" → minutes after midnight. */
export function minutesOf(hhmm: string): number {
  const [h, m] = hhmm.split(":").map(Number) as [number, number];
  return h * 60 + (m || 0);
}

export function hhmm(c: Clock): string {
  return `${String(c.hour).padStart(2, "0")}:${String(c.minute).padStart(2, "0")}`;
}

/** "08:30" → "8:30 AM". */
export function prettyTime(at: string): string {
  const [h, m] = at.split(":").map(Number) as [number, number];
  const ap = h < 12 ? "AM" : "PM";
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${h12}:${String(m).padStart(2, "0")} ${ap}`;
}

/** Time to send today's question? Not if it was logged, asked, skipped or snoozed already. */
export function shouldAsk(o: { enabled: boolean; askAt: string; nowMinutes: number; loggedToday: boolean; askedToday: boolean; skippedToday: boolean; snoozedUntil: number | null; now: number }): boolean {
  if (!o.enabled || o.loggedToday || o.skippedToday) return false;
  if (o.snoozedUntil !== null) return o.now >= o.snoozedUntil;
  if (o.askedToday) return false;
  return o.nowMinutes >= minutesOf(o.askAt);
}

// ───────────────────────── what it shows ─────────────────────────

export interface CheckinLog {
  id: number;
  guild_id: string;
  user_id: string;
  tracker_id: string;
  day: string;
  value: number | null;
  text: string | null;
  unit: string;
  taken_at: number | null;
  logged_at: number;
  source: string;
}

const SPARK = "▁▂▃▄▅▆▇█";

export function sparkline(values: number[]): string {
  if (values.length < 2) return "";
  const lo = Math.min(...values);
  const hi = Math.max(...values);
  return values.map((v) => SPARK[hi === lo ? 3 : Math.round(((v - lo) / (hi - lo)) * 7)]).join("");
}

function fmtNum(n: number): string {
  return Number.isInteger(n) ? String(n) : n.toFixed(1).replace(/\.0$/, "");
}

export function valueText(tr: Tracker, l: Pick<CheckinLog, "value" | "text" | "unit">): string {
  if (tr.kind === "text") return l.text ?? "";
  if (tr.kind === "yesno") return l.value ? "✅ yes" : "❌ not today";
  if (l.value === null) return "";
  const unit = l.unit || tr.unit;
  return `${fmtNum(l.value)}${unit === "/10" ? "/10" : unit ? ` ${unit}` : ""}`;
}

/** The latest log per day, oldest first. */
export function perDay(logs: CheckinLog[]): CheckinLog[] {
  const byDay = new Map<string, CheckinLog>();
  for (const l of [...logs].sort((a, b) => a.logged_at - b.logged_at)) byDay.set(l.day, l);
  return [...byDay.values()].sort((a, b) => a.day.localeCompare(b.day));
}

/** "▼0.6 lb since last time · 7-day avg 183.0" for number check-ins. Empty for others. */
export function trendLine(tr: Tracker, history: CheckinLog[], latest: CheckinLog): string {
  if (tr.kind !== "number" && tr.kind !== "scale") return "";
  const days = perDay(history.filter((l) => l.value !== null && (l.unit || tr.unit) === (latest.unit || tr.unit)));
  const before = days.filter((l) => l.day < latest.day).pop();
  const parts: string[] = [];
  if (before && latest.value !== null && before.value !== null) {
    const d = latest.value - before.value;
    const unit = latest.unit || tr.unit;
    parts.push(Math.abs(d) < 0.05 ? "same as last time" : `${d < 0 ? "▼" : "▲"}${fmtNum(Math.abs(d))}${unit && unit !== "/10" ? ` ${unit}` : ""} since last time`);
  }
  const week = days.filter((l) => l.day > addDays(latest.day, -7) && l.day <= latest.day).map((l) => l.value!);
  if (week.length >= 3) parts.push(`7-day avg ${fmtNum(Math.round((week.reduce((a, b) => a + b, 0) / week.length) * 10) / 10)}`);
  return parts.join(" · ");
}

/** Days with a log in the last 7 (today included). */
export function daysLoggedThisWeek(days: Set<string>, today: string): number {
  let n = 0;
  for (let k = 0; k < 7; k++) if (days.has(addDays(today, -k))) n++;
  return n;
}

// ───────────────────────── one-tap answers ─────────────────────────

/** Where the buttons start for a built-in before there's a first log. Weight has none: everyone's is different. */
const QUICK_CENTER: Record<string, number> = { sleep: 7.5, water: 8 };
const NICE_STEPS = [0.1, 0.2, 0.5, 1, 2, 5, 10, 20, 50, 100, 200, 500, 1000, 2000, 5000];

/** How far apart the one-tap buttons are for a number check-in. */
export function quickStep(unit: string, center: number): number {
  if (unit === "lb") return 0.2;
  if (unit === "kg") return 0.1;
  if (unit === "h") return 0.5;
  if (unit === "cups" || unit === "/10") return 1;
  const raw = Math.abs(center) * 0.04;
  return NICE_STEPS.find((x) => x >= raw) ?? 5000;
}

function roundTo(n: number, step: number): number {
  const decimals = Math.max(0, -Math.floor(Math.log10(step) + 1e-9));
  return Number(n.toFixed(decimals));
}

/**
 * The one-tap answers for a check-in: 1-10 for a scale, and nine numbers around your last one
 * (182.4 → 181.6 … 183.2) for a number. Empty when there's nothing sensible to offer, so it asks you to type it once.
 */
export function quickValues(tr: Tracker, last: { value: number | null; unit: string } | null): number[] {
  if (tr.kind === "scale") return [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];
  if (tr.kind !== "number") return [];
  const center = last?.value ?? (tr.builtin ? QUICK_CENTER[tr.id] : undefined);
  if (center === undefined || center === null || !Number.isFinite(center)) return [];
  const step = quickStep(last?.unit || tr.unit, center);
  const out: number[] = [];
  for (let k = -4; k <= 4; k++) {
    const v = roundTo(center + k * step, step);
    if (v >= 0 && !out.includes(v)) out.push(v);
  }
  return out;
}

/** "What time?" one-tap choices, in minutes ago. */
export const TIME_AGO = [0, 30, 60, 120] as const;

export function agoLabel(mins: number): string {
  if (mins === 0) return "Just now";
  if (mins < 60) return `${mins} min ago`;
  const h = mins / 60;
  return `${h} hour${h === 1 ? "" : "s"} ago`;
}

/** Your last few different written answers ("ran 2 miles, 25 min"), newest first, so the same workout is one tap. */
export function recentAnswers(logs: Pick<CheckinLog, "id" | "text" | "logged_at">[], max = 4): { id: number; text: string }[] {
  const seen = new Set<string>();
  const out: { id: number; text: string }[] = [];
  for (const l of [...logs].sort((a, b) => b.logged_at - a.logged_at)) {
    const text = l.text?.trim();
    if (!text) continue;
    const key = text.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ id: l.id, text });
    if (out.length >= max) break;
  }
  return out;
}

/** Button text for a number: "182.4", "7.5h", "8 cups". */
export function quickLabel(v: number, unit: string): string {
  const n = Number.isInteger(v) ? String(v) : String(v);
  if (!unit || unit === "/10" || unit === "lb" || unit === "kg") return n;
  if (unit === "h") return `${n}h`;
  return `${n} ${unit}`;
}

/**
 * One more check-in to offer, at most once a week, once the ones you have are sticking:
 * at least 5 of the last 7 days logged for each. Null when nothing fits.
 */
export function nextTrackerSuggestion(onIds: string[], logs: Pick<CheckinLog, "tracker_id" | "day">[], today: string, lastSuggested: string | null, catalog: Tracker[] = BUILTIN_TRACKERS): Tracker | null {
  if (!onIds.length) return null;
  if (lastSuggested && addDays(lastSuggested, 7) > today) return null;
  const from = addDays(today, -6);
  for (const id of onIds) {
    const days = new Set(logs.filter((l) => l.tracker_id === id && l.day >= from && l.day <= today).map((l) => l.day));
    if (days.size < 5) return null;
  }
  return catalog.find((tr) => !onIds.includes(tr.id)) ?? null;
}

// ───────────────────────── making your own ─────────────────────────

/** Read the "what kind of answer" box: "number lb", "yes/no", "1-10", "words". */
export function parseKind(text: string): { kind: Kind; unit: string } {
  const s = text.trim().toLowerCase();
  if (!s) return { kind: "yesno", unit: "" };
  if (/(yes|y)\s*\/\s*(no|n)|yes or no|checkbox|did i|done/.test(s)) return { kind: "yesno", unit: "" };
  if (/1\s*-\s*10|1 to 10|scale|rate|rating|out of/.test(s)) return { kind: "scale", unit: "/10" };
  if (/word|text|note|sentence|free|write/.test(s)) return { kind: "text", unit: "" };
  const unit = s.replace(/\b(a|number|of|in|amount|count|how many)\b/g, " ").replace(/[^a-z%/ ]/g, " ").trim().split(/\s+/)[0] ?? "";
  return { kind: "number", unit: unit.slice(0, 12) };
}

const EMOJI_RE = /\p{Extended_Pictographic}(?:\uFE0F|\u200D\p{Extended_Pictographic}|\p{Emoji_Modifier})*|[\u{1F1E6}-\u{1F1FF}]{2}/u;

/** The first emoji in some text, or null. */
export function firstEmoji(text: string): string | null {
  return text.match(EMOJI_RE)?.[0] ?? null;
}

/** Emoji compare equal with or without the invisible "show as emoji" mark. */
export function sameEmoji(a: string | null | undefined, b: string | null | undefined): boolean {
  if (!a || !b) return false;
  const n = (x: string) => x.replace(/\uFE0F/g, "");
  return n(a) === n(b);
}

export function slug(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40);
}

/** Which life area a check-in about this belongs in, from its name and question. */
export function guessArea(name: string, question = ""): AreaKey {
  for (const word of `${name} ${question}`.toLowerCase().split(/[^a-z]+/)) {
    const c = collectionForChannel(word);
    if (c) return collectionOf(c)!.area;
  }
  if (/vitamin|pill|steps|run|walk|gym|eat|food|calorie|protein|skin|teeth|floss|stretch|period|cycle|blood|pressure|sugar|insulin/i.test(`${name} ${question}`)) return "body";
  if (/pray|grateful|gratitude|feel|anxiety|stress|meditat/i.test(`${name} ${question}`)) return "heart";
  if (/read|study|learn|duolingo|language|practice|piano|guitar/i.test(`${name} ${question}`)) return "mind";
  if (/spent|spend|money|save|budget/i.test(`${name} ${question}`)) return "money";
  if (/clean|chore|dish|laundry|plant/i.test(`${name} ${question}`)) return "home";
  return "body";
}

export interface CustomDraft {
  name: string;
  emoji: string;
  question: string;
  kind: Kind;
  unit: string;
  askTime: boolean;
  at: string;
}

/** Check and tidy what someone typed into the "make your own" form. */
export function draftFromForm(f: { name: string; emoji: string; question: string; answer: string; when: string }): { ok: true; draft: CustomDraft } | { ok: false; why: string } {
  const name = f.name.replace(/[<>@#`*_~|]/g, "").trim().slice(0, 32);
  if (!name) return { ok: false, why: "Give it a name, like **Vitamins** or **Steps**." };
  const emoji = firstEmoji(f.emoji) ?? firstEmoji(f.name) ?? "✨";
  const cleanName = name.replace(EMOJI_RE, "").trim() || name;
  const { kind, unit } = parseKind(f.answer);
  const question = (f.question.trim() || defaultQuestion(cleanName, kind, unit)).slice(0, 200);
  const when = parseTime(f.when || "") ?? findClock(f.when || "")?.clock ?? { hour: 20, minute: 0 };
  const askTime = /\btime\b|\bwhen\b/i.test(`${f.answer} ${f.question}`);
  return { ok: true, draft: { name: cleanName, emoji, question, kind, unit, askTime, at: hhmm(when) } };
}

function defaultQuestion(name: string, kind: Kind, unit: string): string {
  if (kind === "yesno") return `Did you do ${name.toLowerCase()} today?`;
  if (kind === "scale") return `${name}, 1 to 10?`;
  if (kind === "text") return `${name}: what happened today?`;
  return `How much ${name.toLowerCase()} today${unit ? ` (${unit})` : ""}?`;
}

export function trackerFromDraft(d: CustomDraft, id: string, createdBy: string): Tracker {
  const area = guessArea(d.name, d.question);
  return {
    id,
    name: d.name,
    emoji: d.emoji,
    question: d.question,
    kind: d.kind,
    unit: d.unit,
    askTime: d.askTime,
    timeLabel: d.askTime ? "at" : "",
    at: d.at,
    area,
    channel: slug(d.name) || id,
    blurb: d.question,
    builtin: false,
    createdBy,
  };
}

export const KIND_LABEL: Record<Kind, string> = { number: "a number", scale: "1 to 10", yesno: "yes or no", text: "a few words" };

/** One line describing a draft, for the confirm screen. */
export function describeDraft(d: CustomDraft): string {
  return [
    `${d.emoji} **${d.name}**`,
    `I'll ask: _${d.question}_`,
    `Answer: ${KIND_LABEL[d.kind]}${d.kind === "number" && d.unit ? ` in ${d.unit}` : ""}${d.askTime ? ", plus what time" : ""}`,
    `Every day at ${prettyTime(d.at)} (skipped if you've logged already)`,
  ].join("\n");
}

// ───────────────────────── storage ─────────────────────────

const SCHEMA = `
CREATE TABLE IF NOT EXISTS checkin_trackers (
  guild_id TEXT NOT NULL,
  id TEXT NOT NULL,
  data TEXT NOT NULL,
  created_by TEXT,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (guild_id, id)
);
CREATE TABLE IF NOT EXISTS checkin_users (
  guild_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  tracker_id TEXT NOT NULL,
  enabled INTEGER NOT NULL DEFAULT 1,
  ask_at TEXT NOT NULL,
  private INTEGER NOT NULL DEFAULT 0,
  since TEXT NOT NULL,
  PRIMARY KEY (guild_id, user_id, tracker_id)
);
CREATE TABLE IF NOT EXISTS checkin_logs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  guild_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  tracker_id TEXT NOT NULL,
  day TEXT NOT NULL,
  value REAL,
  text TEXT,
  unit TEXT NOT NULL DEFAULT '',
  taken_at INTEGER,
  logged_at INTEGER NOT NULL,
  source TEXT NOT NULL DEFAULT 'dm'
);
CREATE INDEX IF NOT EXISTS checkin_logs_user ON checkin_logs(guild_id, user_id, tracker_id, day);
`;

export interface CheckinUser {
  guild_id: string;
  user_id: string;
  tracker_id: string;
  enabled: number;
  ask_at: string;
  private: number;
  since: string;
}

export class CheckinStore {
  constructor(private db: DatabaseSync) {
    db.exec(SCHEMA);
  }

  /** Built-ins plus this server's own, built-ins first. */
  trackers(guildId: string): Tracker[] {
    return [...BUILTIN_TRACKERS, ...this.custom(guildId)];
  }

  tracker(guildId: string, id: string): Tracker | undefined {
    return this.trackers(guildId).find((x) => x.id === id);
  }

  custom(guildId: string): Tracker[] {
    const rows = this.db.prepare("SELECT data FROM checkin_trackers WHERE guild_id = ? ORDER BY created_at").all(guildId) as { data: string }[];
    return rows.map((r) => JSON.parse(r.data) as Tracker);
  }

  addCustom(guildId: string, tr: Tracker, now = Date.now()): void {
    this.db.prepare("INSERT OR REPLACE INTO checkin_trackers (guild_id, id, data, created_by, created_at) VALUES (?, ?, ?, ?, ?)").run(guildId, tr.id, JSON.stringify(tr), tr.createdBy ?? null, now);
  }

  removeCustom(guildId: string, id: string): void {
    this.db.prepare("DELETE FROM checkin_trackers WHERE guild_id = ? AND id = ?").run(guildId, id);
  }

  /** A fresh id for a new check-in, from its name. */
  newId(guildId: string, name: string): string {
    const base = slug(name) || "check-in";
    const taken = new Set(this.trackers(guildId).map((x) => x.id));
    let id = base;
    for (let n = 2; taken.has(id); n++) id = `${base}-${n}`;
    return id;
  }

  setOn(guildId: string, userId: string, tr: Tracker, on: boolean, today: string): void {
    this.db
      .prepare(
        `INSERT INTO checkin_users (guild_id, user_id, tracker_id, enabled, ask_at, private, since) VALUES (?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(guild_id, user_id, tracker_id) DO UPDATE SET enabled = excluded.enabled`,
      )
      .run(guildId, userId, tr.id, on ? 1 : 0, tr.at, tr.privateByDefault ? 1 : 0, today);
  }

  setAskAt(guildId: string, userId: string, trackerId: string, at: string): void {
    this.db.prepare("UPDATE checkin_users SET ask_at = ? WHERE guild_id = ? AND user_id = ? AND tracker_id = ?").run(at, guildId, userId, trackerId);
  }

  setPrivate(guildId: string, userId: string, trackerId: string, priv: boolean): void {
    this.db.prepare("UPDATE checkin_users SET private = ? WHERE guild_id = ? AND user_id = ? AND tracker_id = ?").run(priv ? 1 : 0, guildId, userId, trackerId);
  }

  user(guildId: string, userId: string, trackerId: string): CheckinUser | null {
    return (this.db.prepare("SELECT * FROM checkin_users WHERE guild_id = ? AND user_id = ? AND tracker_id = ?").get(guildId, userId, trackerId) as CheckinUser | undefined) ?? null;
  }

  isOn(guildId: string, userId: string, trackerId: string): boolean {
    return this.user(guildId, userId, trackerId)?.enabled === 1;
  }

  /** Everyone's switched-on check-ins in a server. */
  active(guildId: string): CheckinUser[] {
    return this.db.prepare("SELECT * FROM checkin_users WHERE guild_id = ? AND enabled = 1").all(guildId) as unknown as CheckinUser[];
  }

  /** One person's check-ins, on and off. */
  mine(guildId: string, userId: string): CheckinUser[] {
    return this.db.prepare("SELECT * FROM checkin_users WHERE guild_id = ? AND user_id = ?").all(guildId, userId) as unknown as CheckinUser[];
  }

  log(row: Omit<CheckinLog, "id">): CheckinLog {
    const r = this.db
      .prepare("INSERT INTO checkin_logs (guild_id, user_id, tracker_id, day, value, text, unit, taken_at, logged_at, source) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)")
      .run(row.guild_id, row.user_id, row.tracker_id, row.day, row.value, row.text, row.unit, row.taken_at, row.logged_at, row.source);
    return { ...row, id: Number(r.lastInsertRowid) };
  }

  logs(guildId: string, userId: string, trackerId: string | null, fromDay: string): CheckinLog[] {
    return (
      trackerId
        ? this.db.prepare("SELECT * FROM checkin_logs WHERE guild_id = ? AND user_id = ? AND tracker_id = ? AND day >= ? ORDER BY day, logged_at").all(guildId, userId, trackerId, fromDay)
        : this.db.prepare("SELECT * FROM checkin_logs WHERE guild_id = ? AND user_id = ? AND day >= ? ORDER BY day, logged_at").all(guildId, userId, fromDay)
    ) as unknown as CheckinLog[];
  }

  loggedOn(guildId: string, userId: string, trackerId: string, day: string): boolean {
    return Boolean(this.db.prepare("SELECT 1 FROM checkin_logs WHERE guild_id = ? AND user_id = ? AND tracker_id = ? AND day = ? LIMIT 1").get(guildId, userId, trackerId, day));
  }

  /** Take back the last log ("undo"). */
  deleteLog(id: number): void {
    this.db.prepare("DELETE FROM checkin_logs WHERE id = ?").run(id);
  }

  forget(guildId: string, userId: string, trackerId: string): void {
    this.db.prepare("DELETE FROM checkin_logs WHERE guild_id = ? AND user_id = ? AND tracker_id = ?").run(guildId, userId, trackerId);
  }
}
