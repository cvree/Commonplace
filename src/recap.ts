// The Sunday weekly recap: one post per person in #weekly-recap with their trends (weight line, averages,
// week-over-week change), habits, screen time and game time, then what went well and what slipped.
// No streaks, on purpose. Everything here is pure so it's easy to test; bot.ts gathers the data and posts it.
import { perDay, sparkline, type CheckinLog, type Tracker } from "./checkins.js";
import { addDays } from "./life/schedule.js";

export const RECAP_CHANNEL = "weekly-recap";

export interface CheckinWeek {
  tr: Tracker;
  /** Logs from the last 7 days (today included). */
  week: CheckinLog[];
  /** Logs from the 7 days before that, for the week-over-week change. */
  before: CheckinLog[];
}

export interface RecapLine {
  text: string;
  good?: string;
  slipped?: string;
}

function fmt(n: number): string {
  const r = Math.round(n * 10) / 10;
  return Number.isInteger(r) ? String(r) : r.toFixed(1);
}

function unitText(unit: string): string {
  return unit && unit !== "/10" ? ` ${unit}` : unit === "/10" ? "/10" : "";
}

function avg(xs: number[]): number {
  return xs.reduce((a, b) => a + b, 0) / xs.length;
}

/** One check-in's week as a line, plus what to call out as good or slipping. */
export function checkinLine(c: CheckinWeek): RecapLine {
  const { tr } = c;
  const days = perDay(c.week);
  const n = days.length;
  const name = `${tr.emoji} **${tr.name}**`;
  const logged = `${n}/7 days`;
  if (n === 0) return { text: `${name}: nothing logged this week`, slipped: `${tr.emoji} ${tr.name}: no logs this week` };

  let text: string;
  let slipped: string | undefined;
  if (tr.kind === "number" || tr.kind === "scale") {
    const unit = days[days.length - 1]!.unit || tr.unit;
    const same = days.filter((l) => l.value !== null && (l.unit || tr.unit) === unit);
    const vals = same.map((l) => l.value!);
    const prev = perDay(c.before).filter((l) => l.value !== null && (l.unit || tr.unit) === unit).map((l) => l.value!);
    const u = unitText(unit);
    if (!vals.length) text = `${name}: ${logged}`;
    else if (tr.kind === "scale") {
      const vsLast = prev.length ? ` · last week ${fmt(avg(prev))}/10` : "";
      text = `${name}: avg **${fmt(avg(vals))}/10** · low ${fmt(Math.min(...vals))}, high ${fmt(Math.max(...vals))}${vsLast} · ${sparkline(vals)} · ${logged}`;
    } else if (vals.length === 1) {
      text = `${name}: **${fmt(vals[0]!)}${u}** · ${logged}`;
    } else {
      const first = vals[0]!;
      const last = vals[vals.length - 1]!;
      const d = last - first;
      const change = Math.abs(d) < 0.05 ? "no change" : `${d < 0 ? "▼" : "▲"}${fmt(Math.abs(d))}${u}`;
      const vsLast = prev.length ? ` · avg ${fmt(avg(vals))} vs ${fmt(avg(prev))} last week` : ` · avg ${fmt(avg(vals))}`;
      text = `${name}: ${fmt(first)} → **${fmt(last)}${u}** (${change})${vsLast} · ${sparkline(vals)} · ${logged}`;
    }
  } else if (tr.kind === "yesno") {
    const yes = days.filter((l) => l.value).length;
    const no = n - yes;
    text = `${name}: yes on **${yes} of 7** days${no ? ` · ${no} "not today"` : ""}`;
    if (no >= 2) slipped = `${tr.emoji} ${tr.name}: ${no} days missed`;
    if (7 - n >= 3 && !slipped) slipped = `${tr.emoji} ${tr.name}: only logged ${logged}`;
    return { text, slipped, good: yes >= 6 ? `${tr.emoji} ${tr.name} ${yes}/7` : undefined };
  } else {
    const seen = new Set<string>();
    const texts: string[] = [];
    for (const l of [...days].reverse()) {
      const t = l.text?.trim();
      if (!t || seen.has(t.toLowerCase())) continue;
      seen.add(t.toLowerCase());
      texts.push(t.length > 40 ? `${t.slice(0, 39)}…` : t);
    }
    // A diary's words stay out of the recap: just how many nights.
    text = tr.id === "journal" ? `${name}: ${logged}` : `${name}: ${logged}${texts.length ? ` · ${texts.slice(0, 3).join("; ")}` : ""}`;
  }
  if (!slipped && n <= 3) slipped = `${tr.emoji} ${tr.name}: only logged ${logged}`;
  return { text, slipped, good: n >= 6 ? `${tr.emoji} ${tr.name} logged ${n}/7` : undefined };
}

/** Screen time against the goal: what went well or slipped. */
export function screenCallouts(days: { total_min: number }[], previous: { total_min: number }[], goal: number): { good?: string; slipped?: string } {
  if (!days.length) return {};
  const out: { good?: string; slipped?: string } = {};
  if (goal) {
    const over = days.filter((d) => d.total_min > goal).length;
    if (over >= 3) out.slipped = `📱 Screen time over your goal on ${over} of ${days.length} days`;
    else if (over === 0 && days.length >= 4) out.good = `📱 Under your screen time goal every day logged`;
  }
  if (previous.length) {
    const diff = avg(days.map((d) => d.total_min)) - avg(previous.map((d) => d.total_min));
    if (diff >= 30 && !out.slipped) out.slipped = `📱 Screen time up ${Math.round(diff)} min a day on last week`;
    if (diff <= -30 && !out.good) out.good = `📱 Screen time down ${Math.round(-diff)} min a day on last week`;
  }
  return out;
}

export interface RecapInput {
  name: string;
  from: string;
  today: string;
  checkins: RecapLine[];
  /** Habit lines from the life-systems scorecard. */
  habits: string[];
  screen: string;
  games: string;
  extraGood?: string[];
  extraSlipped?: string[];
  /** A note under the post, e.g. why screen time isn't shown. */
  footer?: string;
}

function shortDay(day: string): string {
  return new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", timeZone: "UTC" }).format(new Date(`${day}T12:00:00Z`));
}

/** The whole post for one person, under Discord's 2,000 characters. Empty when there's nothing to say. */
export function composeRecap(r: RecapInput): string {
  const good = [...r.checkins.map((c) => c.good).filter(Boolean), ...(r.extraGood ?? [])] as string[];
  const slipped = [...r.checkins.map((c) => c.slipped).filter(Boolean), ...(r.extraSlipped ?? [])] as string[];
  if (!r.checkins.length && !r.habits.length && !r.screen && !r.games) return "";
  const parts = [`📆 **Weekly recap · ${r.name}** · ${shortDay(r.from)} to ${shortDay(r.today)}`];
  if (r.checkins.length) parts.push(`**📈 Trends**\n${r.checkins.map((c) => c.text).join("\n")}`);
  if (r.habits.length) parts.push(`**🧭 Habits**\n${r.habits.join("\n")}`);
  if (r.screen) parts.push(r.screen);
  if (r.games) parts.push(r.games);
  parts.push(`**✅ Went well**\n${good.length ? good.join(" · ") : "Showing up for this recap counts. Pick one thing to log every day next week."}`);
  parts.push(`**🪫 What slipped**\n${slipped.length ? slipped.map((s) => `• ${s}`).join("\n") : "Nothing slipped. Nice week."}`);
  if (r.footer) parts.push(`_${r.footer}_`);
  let text = parts.join("\n\n");
  if (text.length > 1990) text = `${text.slice(0, 1985)}…`;
  return text;
}

/** The 7-day window ending today, and the 7 days before it. */
export function recapWindow(today: string): { from: string; prevFrom: string; prevTo: string } {
  const from = addDays(today, -6);
  return { from, prevFrom: addDays(from, -7), prevTo: addDays(from, -1) };
}
