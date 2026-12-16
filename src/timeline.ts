// The day in one view: games, habits, saves, reminders, calendar and screen time, in time order. No AI involved.
import { duration } from "./games.js";
import { utcOffset } from "./time.js";

export type TimelineKind = "calendar" | "reminder" | "habit" | "save" | "game" | "screen";

export interface TimelineEvent {
  at: number;
  /** For things that last (games, calendar events). */
  end?: number;
  kind: TimelineKind;
  title: string;
  detail?: string;
  /** All-day calendar events and the day's screen time have no clock time. */
  allDay?: boolean;
}

export interface DayData {
  day: string;
  games: { game: string; started_at: number; ended_at: number }[];
  habits: { name: string; emoji: string; at: number; result: "done" | "skip" }[];
  /** Habits that were on the list but not ticked, so the printout can show them as open boxes. */
  openHabits: { name: string; emoji: string }[];
  saves: { title: string; collection: string; emoji: string; at: number }[];
  reminders: { text: string; due_at: number; done: boolean }[];
  calendar: { summary: string; start: number; end: number; allDay: boolean }[];
  screen: { total_min: number; pickups: number | null; apps: { app: string; minutes: number }[] } | null;
}

export interface DayTotals {
  screenMin: number | null;
  gameMin: number;
  habitsDone: number;
  habitsTotal: number;
  saves: number;
  reminders: number;
}

export const KIND_ICON: Record<TimelineKind, string> = {
  calendar: "📅",
  reminder: "⏰",
  habit: "✅",
  save: "📌",
  game: "🎮",
  screen: "📱",
};

/** Local midnight of a date, in ms. Checks the offset twice so days when clocks change come out right. */
function localMidnight(day: string, timeZone: string): number {
  const first = Date.parse(`${day}T00:00:00${utcOffset(timeZone, new Date(`${day}T12:00:00Z`))}`);
  return Date.parse(`${day}T00:00:00${utcOffset(timeZone, new Date(first))}`);
}

/** Local midnight to the next local midnight, in ms. */
export function dayBounds(day: string, timeZone: string): { from: number; to: number } {
  const next = new Date(Date.parse(`${day}T12:00:00Z`) + 86_400_000).toISOString().slice(0, 10);
  return { from: localMidnight(day, timeZone), to: localMidnight(next, timeZone) };
}

/** Everything from one day, oldest first. Games that ran past midnight are clipped to the day. */
export function buildTimeline(d: DayData, bounds: { from: number; to: number }): TimelineEvent[] {
  const out: TimelineEvent[] = [];
  for (const c of d.calendar) {
    out.push({ at: c.allDay ? bounds.from : c.start, end: c.allDay ? undefined : c.end, kind: "calendar", title: c.summary || "Busy", allDay: c.allDay });
  }
  for (const r of d.reminders) out.push({ at: r.due_at, kind: "reminder", title: r.text, detail: r.done ? "done" : undefined });
  for (const h of d.habits) {
    if (h.result === "done") out.push({ at: h.at, kind: "habit", title: h.name, detail: h.emoji });
  }
  for (const s of d.saves) out.push({ at: s.at, kind: "save", title: s.title, detail: s.collection });
  // Back-to-back sessions of the same game (a crash, a relaunch) read as one.
  const games = [...d.games].sort((a, b) => a.started_at - b.started_at);
  const merged: { game: string; started_at: number; ended_at: number }[] = [];
  for (const g of games) {
    const last = merged.findLast((m) => m.game === g.game);
    if (last && g.started_at - last.ended_at < 10 * 60_000) last.ended_at = Math.max(last.ended_at, g.ended_at);
    else merged.push({ ...g });
  }
  for (const g of merged) {
    const start = Math.max(g.started_at, bounds.from);
    const end = Math.min(g.ended_at, bounds.to);
    if (end > start) out.push({ at: start, end, kind: "game", title: g.game, detail: duration(end - start) });
  }
  if (d.screen) {
    const top = d.screen.apps.slice(0, 3).map((a) => `${a.app} ${duration(a.minutes * 60_000)}`).join(", ");
    out.push({ at: bounds.from, kind: "screen", title: `Screen time ${duration(d.screen.total_min * 60_000)}`, detail: top || undefined, allDay: true });
  }
  return out.sort((a, b) => Number(Boolean(b.allDay)) - Number(Boolean(a.allDay)) || a.at - b.at);
}

export function dayTotals(d: DayData, events: TimelineEvent[]): DayTotals {
  const done = d.habits.filter((h) => h.result === "done").length;
  return {
    screenMin: d.screen?.total_min ?? null,
    gameMin: Math.round(events.filter((e) => e.kind === "game").reduce((n, e) => n + (e.end! - e.at), 0) / 60_000),
    habitsDone: done,
    habitsTotal: done + d.openHabits.length,
    saves: d.saves.length,
    reminders: d.reminders.length,
  };
}

export function clockLabel(at: number, timeZone: string): string {
  return new Intl.DateTimeFormat("en-US", { timeZone, hour: "numeric", minute: "2-digit" }).format(new Date(at));
}

export function longDay(day: string): string {
  return new Intl.DateTimeFormat("en-US", { weekday: "long", month: "long", day: "numeric", year: "numeric", timeZone: "UTC" }).format(new Date(`${day}T12:00:00Z`));
}

/** One line per event, e.g. "9:05 AM ✅ Water" or "7:30–9:10 PM 🎮 Minecraft (1h 40m)". */
export function eventLine(e: TimelineEvent, timeZone: string): string {
  const when = e.allDay ? "All day" : e.end && e.end - e.at >= 60_000 ? `${clockLabel(e.at, timeZone)}–${clockLabel(e.end, timeZone)}` : clockLabel(e.at, timeZone);
  const icon = e.kind === "habit" && e.detail ? e.detail : KIND_ICON[e.kind];
  const extra = e.kind === "game" || e.kind === "screen" ? (e.detail ? ` (${e.detail})` : "") : e.kind === "reminder" && e.detail ? " ✔" : "";
  return `\`${when.padEnd(8)}\` ${icon} ${e.title}${extra}`;
}

/** The timeline as a Discord message. */
export function timelineText(day: string, events: TimelineEvent[], totals: DayTotals, timeZone: string, max = 40): string {
  const head = `🗓️ **${longDay(day)}**`;
  const stats = [
    totals.screenMin !== null ? `📱 ${duration(totals.screenMin * 60_000)}` : null,
    totals.gameMin ? `🎮 ${duration(totals.gameMin * 60_000)}` : null,
    totals.habitsTotal ? `✅ ${totals.habitsDone}/${totals.habitsTotal} habits` : null,
    totals.saves ? `📌 ${totals.saves} saved` : null,
  ].filter(Boolean);
  if (!events.length) return `${head}\nNothing logged yet for this day. Check off habits, save things, or turn on \`/games on\` and \`/screentime on\`, and it fills in by itself.`;
  const shown = events.slice(0, max).map((e) => eventLine(e, timeZone));
  const more = events.length > max ? `\n…and ${events.length - max} more (the printout has them all).` : "";
  return `${head}${stats.length ? `\n${stats.join(" · ")}` : ""}\n\n${shown.join("\n")}${more}`.slice(0, 1990);
}

/** A week as rows, for the Sunday review: one line per day. */
export function weekLines(days: { day: string; totals: DayTotals }[]): string {
  const name = (day: string) => new Intl.DateTimeFormat("en-US", { weekday: "short", timeZone: "UTC" }).format(new Date(`${day}T12:00:00Z`));
  return days
    .map(({ day, totals: t }) => {
      const parts = [
        t.screenMin !== null ? `📱 ${duration(t.screenMin * 60_000)}` : "📱 –",
        `🎮 ${t.gameMin ? duration(t.gameMin * 60_000) : "–"}`,
        `✅ ${t.habitsTotal ? `${t.habitsDone}/${t.habitsTotal}` : "–"}`,
        `📌 ${t.saves || "–"}`,
      ];
      return `\`${name(day)}\` ${parts.join(" · ")}`;
    })
    .join("\n");
}
