// Authorized collection, part 2: what the reader has actually committed to. Only confirmed things reach the
// planner: calendar events, reminders, birthdays, plans the reader wrote themselves with a day and a time, and
// listings they explicitly said they'd go to. A question about an event is not attendance; a bookmark, a budget
// or past interest is not intention. Changes and cancellations follow the newest message about the same plan.
import { addDays, weekdayOf } from "../life/schedule.js";
import { dayBounds } from "../timeline.js";
import { clock12, localDate, shortDay } from "./dates.js";
import { similarity } from "./freshness.js";
import type { Coming, Evidence, ScheduleRow, Task } from "./types.js";

export interface CalendarItem {
  id?: string;
  summary: string;
  start: number;
  end: number;
  allDay: boolean;
  /** All-day events: the date as written, so it never shifts across time zones. */
  day?: string;
  cancelled?: boolean;
}

export interface ReminderItem {
  id: number | string;
  text: string;
  due_at: number;
  status: "pending" | "done";
}

export interface PostItem {
  id: string;
  channelId: string;
  authorId: string;
  content: string;
  createdAt: number;
  editedAt?: number | null;
}

export interface Commitment {
  key: string;
  day: string; // local date
  at: number | null; // null = no confirmed time
  text: string;
  source: "calendar" | "reminder" | "birthday" | "post" | "accepted";
  evidence: Evidence;
}

const WEEKDAY = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"];
const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];

/** Is this post a question rather than a plan? ("is the potluck at 6?", "what time is dinner") */
export function isQuestion(s: string): boolean {
  const t = s.trim().toLowerCase();
  return /\?\s*$/.test(t) || /^(is|are|was|do|does|did|when|what|where|who|should|can|could|would|will|how)\b/.test(t);
}

const CANCEL = /\b(cancel+ed|cancel+ing|called off|not happening|postponed|no longer|is off|scrapped)\b/i;
const MOVE = /\b(moved|pushed|rescheduled|now at|changed to|instead)\b/i;

/**
 * Read a plan the reader wrote: a day word and a clock time. Returns null unless both are explicit. Relative day
 * words are read against the post's own local date (a "tomorrow" posted Friday means Saturday).
 */
export function parsePlan(content: string, postedAt: number, timeZone: string): { day: string; minutes: number | null; text: string; cancel: boolean } | null {
  const text = content.replace(/<[@#&!]?\d+>/g, "").replace(/\s+/g, " ").trim();
  if (!text || text.length > 200 || isQuestion(text)) return null;
  const base = localDate(postedAt, timeZone);
  const lower = text.toLowerCase();
  let day: string | null = null;
  let m: RegExpMatchArray | null;
  if (/\b(today|tonight|this evening|this morning)\b/.test(lower)) day = base;
  else if (/\btomorrow\b/.test(lower)) day = addDays(base, 1);
  else if ((m = lower.match(/\b(sun|mon|tue|tues|wed|thu|thur|thurs|fri|sat)(?:day|nesday|rsday|urday|sday)?\b/))) {
    const want = WEEKDAY.indexOf(m[1]!.slice(0, 3));
    const now = weekdayOf(base);
    let delta = (want - now + 7) % 7;
    if (/\bnext\b/.test(lower) && delta === 0) delta = 7;
    day = addDays(base, delta);
  } else if ((m = lower.match(/\b(\d{1,2})\/(\d{1,2})\b/))) {
    const mo = Number(m[1]);
    const d = Number(m[2]);
    if (mo >= 1 && mo <= 12 && d >= 1 && d <= 31) {
      let y = Number(base.slice(0, 4));
      if (`${y}-${String(mo).padStart(2, "0")}` < base.slice(0, 7)) y++;
      day = `${y}-${String(mo).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
    }
  } else if ((m = lower.match(new RegExp(`\\b(${MONTHS.join("|")})[a-z]*\\.?\\s+(\\d{1,2})\\b`)))) {
    const mo = MONTHS.indexOf(m[1]!) + 1;
    let y = Number(base.slice(0, 4));
    if (`${y}-${String(mo).padStart(2, "0")}` < base.slice(0, 7)) y++;
    day = `${y}-${String(mo).padStart(2, "0")}-${String(Number(m[2])).padStart(2, "0")}`;
  }
  const cancelled = CANCEL.test(text);
  if (!day && !cancelled) return null;
  const t = lower.match(/\b(\d{1,2})(?::(\d{2}))?\s*(am|pm|a\.m\.|p\.m\.)\b/) ?? lower.match(/\bat (\d{1,2}):(\d{2})\b/);
  let minutes: number | null = null;
  if (t) {
    let h = Number(t[1]) % 12;
    if (t[3] && t[3].startsWith("p")) h += 12;
    if (!t[3] && h < 8) h += 12; // "at 6:30" in a plan means evening
    minutes = h * 60 + Number(t[2] ?? 0);
  }
  const cancel = cancelled;
  const title = text
    .replace(/\b(today|tonight|tomorrow|this (evening|morning)|next)\b/gi, "")
    .replace(/\b(sun|mon|tue|tues|wed|thu|thur|thurs|fri|sat)(day|nesday|rsday|urday|sday)?\b/gi, "")
    .replace(/\b\d{1,2}(:\d{2})?\s*(am|pm|a\.m\.|p\.m\.)/gi, "")
    .replace(/\bat \d{1,2}:\d{2}\b/gi, "")
    .replace(/\b\d{1,2}\/\d{1,2}\b/g, "")
    .replace(CANCEL, "")
    .replace(MOVE, "")
    .replace(/\b(at|on|is|was|has been|been|to|the)\s*$/i, "")
    .replace(/^[\s,:;-]+|[\s,:;.-]+$/g, "")
    .replace(/\s{2,}/g, " ");
  if (title.length < 3) return null;
  return { day: day ?? "", minutes, text: title[0]!.toUpperCase() + title.slice(1), cancel };
}

export interface CommitmentInput {
  timeZone: string;
  planDate: string;
  horizonDays: number;
  cutoff: number;
  calendar: CalendarItem[];
  reminders: ReminderItem[];
  birthdays: { name: string; month: number; day: number }[];
  /** The recipient's own posts in plan channels (#today, #ask, authorized #general), newest last. */
  posts: PostItem[];
  /** Listings the reader explicitly said they'd go to (event id → title/start). */
  accepted: { id: string; title: string; start: number }[];
}

/** Every confirmed commitment from planDate through the horizon, deduplicated, cancellations applied. */
export function collectCommitments(c: CommitmentInput): Commitment[] {
  const out: Commitment[] = [];
  const last = addDays(c.planDate, c.horizonDays);
  const inRange = (d: string) => d >= c.planDate && d <= last;
  for (const e of c.calendar) {
    if (e.cancelled) continue;
    const day = e.allDay ? e.day ?? localDate(e.start + 12 * 3_600_000, "UTC") : localDate(e.start, c.timeZone);
    if (!inRange(day)) continue;
    out.push({ key: `cal:${e.id ?? e.summary}:${day}`, day, at: e.allDay ? null : e.start, text: e.summary || "Busy", source: "calendar", evidence: { ref: `commit:${e.summary}`, source: "calendar", reason: "On your calendar" } });
  }
  for (const r of c.reminders) {
    if (r.status !== "pending") continue;
    const day = localDate(r.due_at, c.timeZone);
    if (!inRange(day)) continue;
    out.push({ key: `rem:${r.id}`, day, at: r.due_at, text: r.text, source: "reminder", evidence: { ref: `commit:${r.text}`, source: "reminders", reason: "A reminder you set" } });
  }
  for (let k = 0; k <= c.horizonDays; k++) {
    const d = addDays(c.planDate, k);
    const [, mo, dd] = d.split("-").map(Number);
    for (const b of c.birthdays) if (b.month === mo && b.day === dd) out.push({ key: `bday:${b.name}:${d}`, day: d, at: null, text: `${b.name}'s birthday`, source: "birthday", evidence: { ref: `commit:${b.name}`, source: "birthdays", reason: "Saved birthday" } });
  }
  // Posts: newest message about a plan wins (moves and cancellations included). Only posts before the cutoff.
  const plans: { title: string; day: string; minutes: number | null; post: PostItem; cancel: boolean }[] = [];
  for (const p of [...c.posts].filter((p) => p.createdAt <= c.cutoff).sort((a, b) => a.createdAt - b.createdAt)) {
    const parsed = parsePlan(p.content, p.createdAt, c.timeZone);
    if (!parsed) continue;
    const prior = plans.findIndex((x) => similarity(x.title, parsed.text) >= 0.5);
    if (prior >= 0) {
      if (parsed.cancel) plans.splice(prior, 1);
      else plans[prior] = { title: plans[prior]!.title, day: parsed.day || plans[prior]!.day, minutes: parsed.minutes ?? plans[prior]!.minutes, post: p, cancel: false };
    } else if (!parsed.cancel && parsed.day) plans.push({ title: parsed.text, day: parsed.day, minutes: parsed.minutes, post: p, cancel: false });
  }
  for (const p of plans) {
    if (!inRange(p.day)) continue;
    const at = p.minutes === null ? null : dayBounds(p.day, c.timeZone).from + p.minutes * 60_000;
    out.push({ key: `post:${p.post.id}`, day: p.day, at, text: p.title, source: "post", evidence: { ref: `commit:${p.title}`, source: "today", channelId: p.post.channelId, messageId: p.post.id, excerpt: p.post.content.slice(0, 120), reason: "A plan you wrote with a day and time" } });
  }
  for (const a of c.accepted) {
    const day = localDate(a.start, c.timeZone);
    if (inRange(day)) out.push({ key: `acc:${a.id}`, day, at: a.start, text: a.title, source: "accepted", evidence: { ref: `commit:${a.title}`, source: "events", reason: "You said you'd go" } });
  }
  // Deduplicate: same day and similar text (a calendar event and the #today post about it).
  const kept: Commitment[] = [];
  for (const x of out.sort((a, b) => sourceRank(a.source) - sourceRank(b.source))) {
    const dup = kept.find((k) => k.day === x.day && (similarity(k.text, x.text) >= 0.5 || k.text.toLowerCase().includes(x.text.toLowerCase()) || x.text.toLowerCase().includes(k.text.toLowerCase())));
    if (dup) {
      if (dup.at === null && x.at !== null) dup.at = x.at; // a confirmed time from another source fills a gap
      continue;
    }
    kept.push({ ...x });
  }
  return kept.sort((a, b) => a.day.localeCompare(b.day) || (a.at ?? 0) - (b.at ?? 0));
}

const sourceRank = (s: Commitment["source"]) => ({ calendar: 0, accepted: 1, reminder: 2, post: 3, birthday: 4 })[s];

/** About ten lightly ruled rows, mostly blank. Timed commitments sit roughly where their hour falls. */
export function scheduleRows(items: Commitment[], planDate: string, timeZone: string, optional: { title: string; start: number } | null, rows = 10): ScheduleRow[] {
  const out: ScheduleRow[] = Array.from({ length: rows }, () => ({}));
  const timed = items.filter((x) => x.day === planDate && x.at !== null).map((x) => ({ at: x.at!, text: x.text, optional: false }));
  if (optional) timed.push({ at: optional.start, text: optional.title, optional: true });
  const from = dayBounds(planDate, timeZone).from;
  for (const t of timed.sort((a, b) => a.at - b.at)) {
    const hour = (t.at - from) / 3_600_000;
    let slot = Math.max(0, Math.min(rows - 1, Math.round(((hour - 7) / 15) * (rows - 1))));
    while (slot < rows && out[slot]!.text) slot++;
    if (slot >= rows) {
      slot = rows - 1;
      while (slot >= 0 && out[slot]!.text) slot--;
      if (slot < 0) break;
    }
    out[slot] = { time: clock12(t.at, timeZone), text: t.text, optional: t.optional };
  }
  return out;
}

/** Confirmed commitments after the plan date, nearest first. All-day ones have no time. */
export function comingUp(items: Commitment[], planDate: string, timeZone: string, max = 3): Coming[] {
  // Reminders are to-dos, not commitments; they stay off "Coming up".
  return items
    .filter((x) => x.day > planDate && x.source !== "reminder")
    .slice(0, max)
    .map((x) => ({ day: shortDay(x.day), time: x.at !== null ? clock12(x.at, timeZone) : undefined, text: x.text }));
}

/** Up to three real open tasks: untimed things due on the plan date, and goal substeps due within three days. */
export function openTasks(items: Commitment[], planDate: string, goalSteps: { text: string; due: string | null }[], max = 3): Task[] {
  const out: Task[] = [];
  for (const x of items) if (x.day === planDate && x.at === null && x.source !== "birthday" && out.length < max) out.push({ text: x.text });
  for (const x of items) if (x.day === planDate && x.source === "birthday" && out.length < max) out.push({ text: `Wish ${x.text.replace(/'s birthday$/, "")} a happy birthday` });
  for (const s of goalSteps) {
    if (out.length >= max || !s.due) continue;
    const d = Math.round((Date.parse(`${s.due}T12:00:00Z`) - Date.parse(`${planDate}T12:00:00Z`)) / 86_400_000);
    const clean = s.text.replace(/\s*\(?(?:by|due|before)\s+[\w/.-]+\)?\s*$/i, "").trim();
    if (d >= 0 && d <= 3 && !out.some((t) => t.text.startsWith(clean))) out.push({ text: `${clean[0]!.toUpperCase()}${clean.slice(1)}${d === 0 ? " · due today" : ` · due ${shortDay(s.due)}`}` });
  }
  return out;
}
