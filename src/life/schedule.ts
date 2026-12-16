import { SYSTEMS, type LifeSystem } from "./systems.js";

// Days are local calendar dates as "YYYY-MM-DD". All the math here is pure, so it's easy to test.

const DAY = 86_400_000;

function ms(day: string): number {
  const [y, m, d] = day.split("-").map(Number) as [number, number, number];
  return Date.UTC(y, m - 1, d);
}

function fmt(t: number): string {
  return new Date(t).toISOString().slice(0, 10);
}

export function addDays(day: string, n: number): string {
  return fmt(ms(day) + n * DAY);
}

export function weekdayOf(day: string): number {
  return new Date(ms(day)).getUTCDay();
}

function ymd(day: string): [number, number, number] {
  return day.split("-").map(Number) as [number, number, number];
}

function make(y: number, m: number, d: number): string {
  // Clamp to the month's length so "the 31st" works in short months.
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return fmt(Date.UTC(y, m - 1, Math.min(d, last)));
}

/** The most recent date on or before `months[]`/`d` that is not after `today`. */
function latestMonthly(today: string, months: number[], d: number): string {
  let [y, m] = ymd(today);
  for (let i = 0; i < 14; i++) {
    if (months.includes(m)) {
      const candidate = make(y, m, d);
      if (candidate <= today) return candidate;
    }
    m -= 1;
    if (m === 0) {
      m = 12;
      y -= 1;
    }
  }
  return make(y, months[0]!, d);
}

const ALL_MONTHS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];

/** When the current round of a repeating system began. Null for one-time, ongoing and as-needed systems. */
export function periodStart(s: LifeSystem, today: string): string | null {
  switch (s.cadence) {
    case "daily":
      return today;
    case "weekly":
      return addDays(today, -((weekdayOf(today) - (s.weekday ?? 0) + 7) % 7));
    case "monthly":
      return latestMonthly(today, ALL_MONTHS, s.day ?? 1);
    case "quarterly":
      return latestMonthly(today, [1, 4, 7, 10], s.day ?? 1);
    case "seasonal":
      return latestMonthly(today, [3, 6, 9, 12], s.day ?? 1);
    case "annually":
      return latestMonthly(today, [s.month ?? 1], s.day ?? 1);
    default:
      return null;
  }
}

/** Systems whose first round is a setup: one-time ones, and ones that come around monthly or less. */
export function startsWithSetup(s: LifeSystem): boolean {
  return ["once", "monthly", "quarterly", "seasonal", "annually"].includes(s.cadence);
}

export interface UserSystemState {
  on: boolean;
  /** The last day it was done or skipped. */
  lastHandled: string | null;
}

/** Is a repeating system due today? (Setup-first systems that were never handled go to the setup queue instead.) */
export function isDue(s: LifeSystem, st: UserSystemState, today: string, startDay: string): boolean {
  if (!st.on) return false;
  const ps = periodStart(s, today);
  if (!ps) return false;
  if (s.cadence === "daily") return st.lastHandled !== today;
  if (startsWithSetup(s) && !st.lastHandled) return false;
  if (s.cadence === "weekly" && !st.lastHandled && ps < startDay) return false; // first full week starts on its day
  return !st.lastHandled || st.lastHandled < ps;
}

/**
 * One-time setups and first rounds still waiting, in chart order.
 * With `setUp` (systems whose walkthrough is done), the run-as-you-go systems (gift ideas, reading capture...)
 * queue up too until they're set up or used, since they never show up in a check-in otherwise.
 */
export function setupQueue(states: Map<string, UserSystemState>, setUp?: Set<string>): LifeSystem[] {
  return SYSTEMS.filter((s) => {
    const st = states.get(s.id);
    if (!st?.on || st.lastHandled) return false;
    if (startsWithSetup(s)) return true;
    return Boolean(setUp) && (s.cadence === "ongoing" || s.cadence === "as-needed") && !setUp!.has(s.id);
  });
}

/** Habits (daily and weekly) count as set up once their walkthrough is done or they've been used. */
export function needsSetup(s: LifeSystem, st: UserSystemState | undefined, setUp: Set<string>): boolean {
  return !startsWithSetup(s) && !st?.lastHandled && !setUp.has(s.id);
}

/** The order new systems are offered in: the basics first, then the rest in chart order. */
export const SMALL_START = ["hydration", "minimum-workout", "home-reset"];

/**
 * One new system to suggest on the morning check-in, at most once a week, once the habits you have are sticking
 * (60% of daily check-offs over the last 7 days). Null when nothing fits.
 */
export function nextSuggestion(states: Map<string, UserSystemState>, logs: LogRow[], today: string, startDay: string, lastSuggested: string | null): LifeSystem | null {
  const off = SYSTEMS.filter((s) => !states.get(s.id)?.on);
  if (!off.length) return null;
  if (addDays(startDay, 7) > today) return null;
  if (lastSuggested && addDays(lastSuggested, 7) > today) return null;
  const daily = SYSTEMS.filter((s) => s.cadence === "daily" && states.get(s.id)?.on).map((s) => s.id);
  if (daily.length) {
    const from = addDays(today, -6);
    const done = new Set(logs.filter((l) => l.result === "done" && l.day >= from && l.day <= today && daily.includes(l.system_id)).map((l) => `${l.system_id}|${l.day}`));
    if (done.size / (daily.length * 7) < 0.6) return null;
  }
  return off.find((s) => s.basic) ?? off[0]!;
}

export type Slot = "morning" | "evening";

/** Which systems go in a check-in. Morning: daily morning habits, anything due, and the next 2 setups. Evening: evening habits. */
export function digestFor(slot: Slot, states: Map<string, UserSystemState>, today: string, startDay: string, setupsPerDay = 2, setUp?: Set<string>): {
  habits: LifeSystem[];
  due: LifeSystem[];
  setup: LifeSystem[];
} {
  const on = (s: LifeSystem) => states.get(s.id) ?? { on: false, lastHandled: null };
  const habits = SYSTEMS.filter((s) => s.cadence === "daily" && (s.slot ?? "morning") === slot && isDue(s, on(s), today, startDay));
  if (slot === "evening") return { habits, due: [], setup: [] };
  const due = SYSTEMS.filter((s) => s.cadence !== "daily" && isDue(s, on(s), today, startDay));
  return { habits, due, setup: setupQueue(states, setUp).slice(0, setupsPerDay) };
}

/** Consecutive days (daily) or weeks (weekly) done, counting back from today. Today not done yet doesn't break it. */
export function streak(s: LifeSystem, doneDays: Set<string>, today: string): number {
  if (s.cadence !== "daily" && s.cadence !== "weekly") return 0;
  const step = s.cadence === "daily" ? 1 : 7;
  let start = periodStart(s, today)!;
  const doneIn = (from: string) => {
    for (let i = 0; i < step; i++) if (doneDays.has(addDays(from, i))) return true;
    return false;
  };
  if (!doneIn(start)) start = addDays(start, -step); // the current round isn't over yet
  let n = 0;
  while (doneIn(start) && n < 1000) {
    n++;
    start = addDays(start, -step);
  }
  return n;
}

export interface LogRow {
  system_id: string;
  day: string;
  result: "done" | "skip";
}

/** The Sunday scorecard for one person, as short lines. */
export function scorecard(name: string, states: Map<string, UserSystemState>, logs: LogRow[], today: string): string[] {
  const on = SYSTEMS.filter((s) => states.get(s.id)?.on);
  if (on.length === 0) return [];
  const weekAgo = addDays(today, -6);
  const thisWeek = logs.filter((l) => l.result === "done" && l.day >= weekAgo && l.day <= today);
  const setUp = on.filter((s) => !startsWithSetup(s) || states.get(s.id)?.lastHandled).length;
  const doneBy = new Map<string, Set<string>>();
  for (const l of logs) if (l.result === "done") doneBy.set(l.system_id, (doneBy.get(l.system_id) ?? new Set()).add(l.day));

  const streaks = on
    .map((s) => ({ s, n: streak(s, doneBy.get(s.id) ?? new Set(), today) }))
    .filter((x) => x.n >= 3)
    .sort((a, b) => b.n - a.n)
    .slice(0, 3)
    .map((x) => `${x.s.emoji} ${x.s.name} ${x.n}${x.s.cadence === "daily" ? "d" : "w"}`);
  const slipping = on
    .filter((s) => s.cadence === "daily")
    .map((s) => ({ s, n: thisWeek.filter((l) => l.system_id === s.id).length }))
    .filter((x) => x.n < 3)
    .sort((a, b) => a.n - b.n)
    .slice(0, 2)
    .map((x) => `${x.s.name} (${x.n}/7)`);

  const lines = [`**${name}**: ${setUp}/${on.length} systems running · ${thisWeek.length} check-offs this week`];
  if (streaks.length) lines.push(`🔥 ${streaks.join(" · ")}`);
  if (slipping.length) lines.push(`🪫 Slipping: ${slipping.join(", ")}`);
  const next = setupQueue(states)[0];
  if (next) lines.push(`➡️ Next setup: ${next.emoji} ${next.name}`);
  return lines;
}
