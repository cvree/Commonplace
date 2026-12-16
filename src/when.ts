// Understands time words in questions ("last weekend", "in October", "yesterday") so search can stick to that stretch.
import { utcOffset } from "./time.js";

export interface TimeRange {
  from: number;
  to: number;
  /** Plain words for the stretch, e.g. "last weekend". */
  label: string;
  /** The question with the time words taken out, for keyword search. */
  rest: string;
}

const DAY = 86_400_000;
const MONTHS = ["january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december"];
const MONTH_RE = MONTHS.map((m) => `${m}|${m.slice(0, 3)}`).join("|");

/** "2026-12-16" for a time, in the given time zone. */
export function localDate(timeZone: string, at: number): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(at));
}

/** The moment a local day starts. */
export function startOfLocalDay(date: string, timeZone: string): number {
  const guess = Date.parse(`${date}T12:00:00Z`);
  return Date.parse(`${date}T00:00:00${utcOffset(timeZone, new Date(guess))}`);
}

function shift(date: string, days: number): string {
  return new Date(Date.parse(`${date}T12:00:00Z`) + days * DAY).toISOString().slice(0, 10);
}

/** 0 = Monday … 6 = Sunday. */
function weekdayMon(date: string): number {
  return (new Date(`${date}T12:00:00Z`).getUTCDay() + 6) % 7;
}

/**
 * Finds the first time phrase in a question. Weeks start on Monday; "weekend" is Saturday and Sunday.
 * Returns null when the question names no time.
 */
export function timeRange(question: string, timeZone: string, now = Date.now()): TimeRange | null {
  const q = question.toLowerCase();
  const today = localDate(timeZone, now);
  const day = (d: string) => startOfLocalDay(d, timeZone);
  const make = (match: string, fromDate: string, toDateExclusive: string, label: string): TimeRange => ({
    from: day(fromDate),
    to: Math.min(day(toDateExclusive), now) - 1,
    label,
    rest: question.replace(new RegExp(match.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i"), " ").replace(/\s+/g, " ").trim(),
  });

  const rules: [RegExp, (m: RegExpMatchArray) => TimeRange | null][] = [
    [/\b(?:in the )?(?:last|past) (\d{1,3}) days?\b/, (m) => make(m[0], shift(today, -Number(m[1]) + 1), shift(today, 1), `the last ${m[1]} days`)],
    [/\blast night\b/, (m) => {
      const r = make(m[0], shift(today, -1), shift(today, 1), "last night");
      return { ...r, from: day(shift(today, -1)) + 17 * 3_600_000, to: Math.min(day(today) + 6 * 3_600_000, now) };
    }],
    [/\btonight\b|\btoday\b|\bthis morning\b/, (m) => make(m[0], today, shift(today, 1), "today")],
    [/\byesterday\b/, (m) => make(m[0], shift(today, -1), today, "yesterday")],
    [/\b(?:this|the) weekend\b/, (m) => {
      const wd = weekdayMon(today);
      const sat = wd >= 5 ? shift(today, 5 - wd) : shift(today, 5 - wd - 7);
      return make(m[0], sat, shift(sat, 2), "the weekend");
    }],
    [/\blast weekend\b/, (m) => {
      const wd = weekdayMon(today);
      const sat = shift(today, 5 - wd - 7);
      return make(m[0], sat, shift(sat, 2), "last weekend");
    }],
    [/\bthis week\b/, (m) => make(m[0], shift(today, -weekdayMon(today)), shift(today, 1), "this week")],
    [/\blast week\b/, (m) => {
      const mon = shift(today, -weekdayMon(today) - 7);
      return make(m[0], mon, shift(mon, 7), "last week");
    }],
    [/\bthis month\b/, (m) => make(m[0], `${today.slice(0, 7)}-01`, shift(today, 1), "this month")],
    [/\blast month\b/, (m) => {
      const [y, mo] = today.split("-").map(Number) as [number, number];
      const start = mo === 1 ? `${y - 1}-12-01` : `${y}-${String(mo - 1).padStart(2, "0")}-01`;
      return make(m[0], start, `${today.slice(0, 7)}-01`, "last month");
    }],
    [new RegExp(`\\b(?:in|during|from|back in)?\\s*(${MONTH_RE})\\b(?:\\s+(\\d{4}))?`), (m) => {
      const word = m[1]!;
      // "may" is usually the verb ("may I…"); only count it with "in"/"during" or a year.
      if (word === "may" && !/^(in|during|from|back in)\s/.test(m[0].trim()) && !m[2]) return null;
      const idx = MONTHS.findIndex((x) => x === word || x.slice(0, 3) === word);
      const [ty, tm] = today.split("-").map(Number) as [number, number];
      const year = m[2] ? Number(m[2]) : idx + 1 > tm ? ty - 1 : ty; // the most recent one
      const start = `${year}-${String(idx + 1).padStart(2, "0")}-01`;
      const end = idx === 11 ? `${year + 1}-01-01` : `${year}-${String(idx + 2).padStart(2, "0")}-01`;
      const name = MONTHS[idx]!;
      return make(m[0].trim(), start, end, `${name[0]!.toUpperCase()}${name.slice(1)}${m[2] ? ` ${m[2]}` : ""}`);
    }],
  ];
  for (const [re, build] of rules) {
    const m = q.match(re);
    if (!m) continue;
    const r = build(m);
    if (r && r.from < r.to) return r;
  }
  return null;
}

/** "Sat, Nov 8, 11:40 PM": when something happened, in the server's time zone. */
export function whenLabel(at: number, timeZone: string, withYear = false): string {
  return new Intl.DateTimeFormat("en-US", {
    timeZone,
    weekday: "short",
    month: "short",
    day: "numeric",
    ...(withYear ? { year: "numeric" } : {}),
    hour: "numeric",
    minute: "2-digit",
  }).format(new Date(at));
}

/** "Nov 8": a short date for citations. */
export function shortDate(at: number, timeZone: string): string {
  return new Intl.DateTimeFormat("en-US", { timeZone, month: "short", day: "numeric" }).format(new Date(at));
}
