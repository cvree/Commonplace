// Which day an issue is FOR, and what it may know. Kept separate from the scheduler so every caller agrees:
//  - the morning run on day D plans D (and reflects D-1's activity)
//  - the evening run on day D plans D+1 (and reflects D)
//  - a manual print before the evening hour plans today; after it, tomorrow
//  - an explicit day is reproducible: it plans that day, with a cutoff at that day's local midnight
// So Saturday evening and Sunday morning both plan Sunday, with Monday's suggestions.
import { addDays, weekdayOf } from "../life/schedule.js";
import { localClock } from "../time.js";
import { dayBounds } from "../timeline.js";

export interface IssueDates {
  planDate: string;
  activityDate: string;
  generatedAt: number;
  /** Nothing published or created after this may appear in the issue. */
  cutoff: number;
  timeZone: string;
  sunday: boolean;
  /** The next day, for "Coming up" and suggestions. */
  nextDate: string;
}

export type IssueTrigger = { kind: "morning" } | { kind: "evening" } | { kind: "manual"; eveningHour: number } | { kind: "explicit"; planDate: string };

export function issueDates(trigger: IssueTrigger, timeZone: string, now = Date.now()): IssueDates {
  const clock = localClock(timeZone, new Date(now));
  let planDate: string;
  let cutoff = now;
  switch (trigger.kind) {
    case "morning":
      planDate = clock.date;
      break;
    case "evening":
      planDate = addDays(clock.date, 1);
      break;
    case "manual":
      planDate = clock.hour >= trigger.eveningHour ? addDays(clock.date, 1) : clock.date;
      break;
    case "explicit": {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(trigger.planDate)) throw new Error(`Bad plan date ${trigger.planDate}`);
      planDate = trigger.planDate;
      // A past or future day is rebuilt as it would have looked the night before: no later facts leak in.
      cutoff = Math.min(now, dayBounds(planDate, timeZone).from);
      break;
    }
  }
  return {
    planDate,
    activityDate: addDays(planDate, -1),
    generatedAt: now,
    cutoff,
    timeZone,
    sunday: weekdayOf(planDate) === 0,
    nextDate: addDays(planDate, 1),
  };
}

const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const SHORT_MONTHS = ["Jan.", "Feb.", "March", "April", "May", "June", "July", "Aug.", "Sept.", "Oct.", "Nov.", "Dec."];

export function weekdayName(day: string): string {
  return WEEKDAYS[weekdayOf(day)]!;
}

/** "SUNDAY, DECEMBER 27, 2026" */
export function dateLine(day: string): string {
  const [y, m, d] = day.split("-").map(Number);
  return `${weekdayName(day)}, ${MONTHS[m! - 1]} ${d}, ${y}`.toUpperCase();
}

/** "Dec. 26" (AP style). */
export function apDate(day: string): string {
  const [, m, d] = day.split("-").map(Number);
  return `${SHORT_MONTHS[m! - 1]} ${d}`;
}

/** "Mon 28" */
export function shortDay(day: string): string {
  return `${weekdayName(day).slice(0, 3)} ${Number(day.slice(8, 10))}`;
}

export function monthName(m: number): string {
  return MONTHS[m - 1]!;
}

/** A local "6:30 pm" for a timestamp. */
export function clock12(at: number, timeZone: string): string {
  return new Intl.DateTimeFormat("en-US", { timeZone, hour: "numeric", minute: "2-digit", hour12: true })
    .format(new Date(at))
    .replace(":00", "")
    .replace(" AM", " am")
    .replace(" PM", " pm");
}

/** The local date (YYYY-MM-DD) of a timestamp. */
export function localDate(at: number, timeZone: string): string {
  return localClock(timeZone, new Date(at)).date;
}

/** Whole local days from a to b (b later = positive). */
export function daysBetween(a: string, b: string): number {
  return Math.round((Date.parse(`${b}T12:00:00Z`) - Date.parse(`${a}T12:00:00Z`)) / 86_400_000);
}
