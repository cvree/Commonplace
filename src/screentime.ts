// Screen time: phones don't let other apps read it, so Dodo reads a screenshot of the Screen Time
// (iPhone) or Digital Wellbeing (Android) screen once a day with the AI's eyes, and keeps the numbers.
import type { DatabaseSync } from "node:sqlite";
import { parseJson, type Brain, type Part } from "./brain/brain.js";
import { duration } from "./games.js";

export interface ScreenDay {
  guild_id: string;
  user_id: string;
  /** Local date the numbers are for, YYYY-MM-DD. */
  day: string;
  total_min: number;
  pickups: number | null;
  /** When it was logged. */
  at: number;
}

export interface ScreenApp {
  day: string;
  app: string;
  minutes: number;
}

export interface ScreenReading {
  /** False when the picture isn't a screen time screen at all. */
  ok: boolean;
  /** "day" for one day, "week" for a weekly average/total, which isn't logged as a day. */
  period: "day" | "week" | "other";
  /** The date the screen shows, if it shows one (YYYY-MM-DD), else null (then "Today" is assumed). */
  date: string | null;
  totalMinutes: number;
  pickups: number | null;
  apps: { name: string; minutes: number }[];
}

export const SCREEN_SCHEMA = {
  type: "object",
  properties: {
    is_screen_time: { type: "boolean", description: "True only for an iPhone Screen Time or Android Digital Wellbeing screen" },
    period: { type: "string", enum: ["day", "week", "other"], description: "day = one day's numbers; week = a weekly view or daily average" },
    date: { type: "string", description: "The day shown as YYYY-MM-DD if a weekday or date is visible; empty if it says Today or nothing" },
    total_minutes: { type: "integer", description: "Total screen time for that day in minutes (e.g. 3h 12m = 192)" },
    pickups: { type: "integer", description: "Pickups / unlocks if shown, else -1" },
    apps: {
      type: "array",
      description: "Each app or category row with its time, as shown, most used first",
      items: {
        type: "object",
        properties: { name: { type: "string" }, minutes: { type: "integer" } },
        required: ["name", "minutes"],
      },
    },
  },
  required: ["is_screen_time", "period", "date", "total_minutes", "pickups", "apps"],
};

/** Words that make an image caption or photo description mean "this is my screen time". */
export const SCREEN_WORDS = /\b(screen ?time|digital wellbeing|screentime)\b/i;

/** Clean up what the AI read: drop nonsense, keep the numbers inside a day. */
export function normalizeReading(raw: {
  is_screen_time?: boolean;
  period?: string;
  date?: string;
  total_minutes?: number;
  pickups?: number;
  apps?: { name?: string; minutes?: number }[];
}): ScreenReading {
  const apps = (raw.apps ?? [])
    .filter((a) => a && typeof a.name === "string" && a.name.trim() && Number.isFinite(a.minutes) && (a.minutes ?? 0) > 0)
    .map((a) => ({ name: a.name!.trim().slice(0, 40), minutes: Math.min(Math.round(a.minutes!), 24 * 60) }));
  // Same app twice (category + app rows can repeat): keep the bigger number.
  const byName = new Map<string, { name: string; minutes: number }>();
  for (const a of apps) {
    const k = a.name.toLowerCase();
    if ((byName.get(k)?.minutes ?? -1) < a.minutes) byName.set(k, a);
  }
  const clean = [...byName.values()].sort((a, b) => b.minutes - a.minutes).slice(0, 15);
  let total = Number.isFinite(raw.total_minutes) ? Math.round(raw.total_minutes!) : 0;
  if (total <= 0) total = clean.reduce((n, a) => n + a.minutes, 0);
  total = Math.min(Math.max(total, 0), 24 * 60);
  const period = raw.period === "week" || raw.period === "other" ? raw.period : "day";
  const date = /^\d{4}-\d{2}-\d{2}$/.test(raw.date ?? "") ? raw.date! : null;
  const pickups = Number.isFinite(raw.pickups) && raw.pickups! >= 0 ? Math.round(raw.pickups!) : null;
  return { ok: Boolean(raw.is_screen_time) && total > 0, period, date, totalMinutes: total, pickups, apps: clean };
}

/** Read a Screen Time / Digital Wellbeing screenshot. One quick AI call. */
export async function readScreenshot(brain: Brain, images: Part[], today: string, weekday: string): Promise<ScreenReading> {
  const text = await brain.generate({
    tier: "fast",
    system: `You read phone screen time screenshots (iPhone Settings → Screen Time, or Android Digital Wellbeing).
Today is ${weekday} ${today}. Copy the numbers exactly as shown; convert "2h 5m" to 125 minutes.
If several screenshots are given, they are the same day scrolled: combine the app lists.
If the screen shows a week or a daily average, set period to "week".`,
    input: [...images, { text: "Read this screen time screenshot." }],
    json: SCREEN_SCHEMA,
  });
  return normalizeReading(parseJson(text));
}

/** Which day a screenshot is for: the date on screen if it's within the last week, else today (yesterday before 4 AM). */
export function dayFor(reading: ScreenReading, today: string, hour: number, fallback?: string): string {
  if (reading.date && reading.date <= today && reading.date >= shiftDay(today, -7)) return reading.date;
  if (fallback) return fallback;
  return hour < 4 ? shiftDay(today, -1) : today;
}

export function shiftDay(day: string, n: number): string {
  const d = new Date(`${day}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

const SCHEMA = `
CREATE TABLE IF NOT EXISTS screen_users (
  guild_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  enabled INTEGER NOT NULL DEFAULT 1,
  goal_min INTEGER NOT NULL DEFAULT 0,
  device TEXT NOT NULL DEFAULT '',
  PRIMARY KEY (guild_id, user_id)
);
CREATE TABLE IF NOT EXISTS screen_days (
  guild_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  day TEXT NOT NULL,
  total_min INTEGER NOT NULL,
  pickups INTEGER,
  at INTEGER NOT NULL,
  PRIMARY KEY (guild_id, user_id, day)
);
CREATE TABLE IF NOT EXISTS screen_apps (
  guild_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  day TEXT NOT NULL,
  app TEXT NOT NULL,
  minutes INTEGER NOT NULL,
  PRIMARY KEY (guild_id, user_id, day, app)
);
`;

export interface ScreenUser {
  guild_id: string;
  user_id: string;
  enabled: number;
  goal_min: number;
  device: string;
}

export class ScreenLog {
  constructor(private db: DatabaseSync) {
    db.exec(SCHEMA);
  }

  setTracking(guildId: string, userId: string, on: boolean): void {
    this.db
      .prepare(
        `INSERT INTO screen_users (guild_id, user_id, enabled) VALUES (?, ?, ?)
         ON CONFLICT(guild_id, user_id) DO UPDATE SET enabled = excluded.enabled`,
      )
      .run(guildId, userId, on ? 1 : 0);
  }

  setGoal(guildId: string, userId: string, minutes: number): void {
    this.db
      .prepare(
        `INSERT INTO screen_users (guild_id, user_id, enabled, goal_min) VALUES (?, ?, 1, ?)
         ON CONFLICT(guild_id, user_id) DO UPDATE SET goal_min = excluded.goal_min`,
      )
      .run(guildId, userId, Math.max(0, Math.round(minutes)));
  }

  setDevice(guildId: string, userId: string, device: "iphone" | "android"): void {
    this.db
      .prepare(
        `INSERT INTO screen_users (guild_id, user_id, enabled, device) VALUES (?, ?, 1, ?)
         ON CONFLICT(guild_id, user_id) DO UPDATE SET device = excluded.device`,
      )
      .run(guildId, userId, device);
  }

  user(guildId: string, userId: string): ScreenUser | null {
    return (this.db.prepare("SELECT * FROM screen_users WHERE guild_id = ? AND user_id = ?").get(guildId, userId) as ScreenUser | undefined) ?? null;
  }

  isOn(guildId: string, userId: string): boolean {
    return this.user(guildId, userId)?.enabled === 1;
  }

  users(guildId: string): ScreenUser[] {
    return this.db.prepare("SELECT * FROM screen_users WHERE guild_id = ? AND enabled = 1").all(guildId) as unknown as ScreenUser[];
  }

  /** Save one day's numbers, replacing what was there for that day. */
  save(guildId: string, userId: string, day: string, r: ScreenReading, at = Date.now()): void {
    this.db.exec("BEGIN");
    try {
      this.db
        .prepare(
          `INSERT INTO screen_days (guild_id, user_id, day, total_min, pickups, at) VALUES (?, ?, ?, ?, ?, ?)
           ON CONFLICT(guild_id, user_id, day) DO UPDATE SET total_min = excluded.total_min, pickups = excluded.pickups, at = excluded.at`,
        )
        .run(guildId, userId, day, r.totalMinutes, r.pickups, at);
      this.db.prepare("DELETE FROM screen_apps WHERE guild_id = ? AND user_id = ? AND day = ?").run(guildId, userId, day);
      const ins = this.db.prepare("INSERT OR REPLACE INTO screen_apps (guild_id, user_id, day, app, minutes) VALUES (?, ?, ?, ?, ?)");
      for (const a of r.apps) ins.run(guildId, userId, day, a.name, a.minutes);
      this.db.exec("COMMIT");
    } catch (err) {
      this.db.exec("ROLLBACK");
      throw err;
    }
  }

  days(guildId: string, userId: string, fromDay: string, toDay: string): ScreenDay[] {
    return this.db
      .prepare("SELECT * FROM screen_days WHERE guild_id = ? AND user_id = ? AND day >= ? AND day <= ? ORDER BY day")
      .all(guildId, userId, fromDay, toDay) as unknown as ScreenDay[];
  }

  day(guildId: string, userId: string, day: string): ScreenDay | null {
    return this.days(guildId, userId, day, day)[0] ?? null;
  }

  apps(guildId: string, userId: string, fromDay: string, toDay: string): ScreenApp[] {
    return this.db
      .prepare("SELECT day, app, minutes FROM screen_apps WHERE guild_id = ? AND user_id = ? AND day >= ? AND day <= ? ORDER BY day, minutes DESC")
      .all(guildId, userId, fromDay, toDay) as unknown as ScreenApp[];
  }

  forget(guildId: string, userId: string): void {
    this.db.prepare("DELETE FROM screen_days WHERE guild_id = ? AND user_id = ?").run(guildId, userId);
    this.db.prepare("DELETE FROM screen_apps WHERE guild_id = ? AND user_id = ?").run(guildId, userId);
  }
}

// ---------- words ----------

/** Minutes per app over several days, most used first. */
export function appTotals(apps: ScreenApp[]): { app: string; minutes: number }[] {
  const by = new Map<string, number>();
  for (const a of apps) by.set(a.app, (by.get(a.app) ?? 0) + a.minutes);
  return [...by.entries()].map(([app, minutes]) => ({ app, minutes })).sort((a, b) => b.minutes - a.minutes);
}

/** "📱 3h 12m on Tue Dec 15 · top: Instagram 1h 05m, YouTube 48m". */
export function readingLine(day: string, r: ScreenReading, goal = 0): string {
  const top = r.apps.slice(0, 3).map((a) => `${a.name} ${duration(a.minutes * 60_000)}`).join(", ");
  const goalNote = goal ? (r.totalMinutes <= goal ? ` ✅ under your ${duration(goal * 60_000)} goal` : ` (goal ${duration(goal * 60_000)})`) : "";
  return `📱 **${duration(r.totalMinutes * 60_000)}** on ${dayLabel(day)}${goalNote}${top ? `\nTop: ${top}` : ""}${r.pickups ? ` · ${r.pickups} pickups` : ""}`;
}

export function dayLabel(day: string): string {
  return new Intl.DateTimeFormat("en-US", { weekday: "short", month: "short", day: "numeric", timeZone: "UTC" }).format(new Date(`${day}T12:00:00Z`));
}

/** A week (or more) in words: average, best and worst day, top apps, compared with the week before. */
export function screenSummary(days: ScreenDay[], apps: ScreenApp[], label: string, previous: ScreenDay[] = [], goal = 0): string {
  if (!days.length) return "";
  const avg = days.reduce((n, d) => n + d.total_min, 0) / days.length;
  const lines = [`📱 **Screen time, ${label}: ${duration(avg * 60_000)} a day** on average (${days.length} day${days.length === 1 ? "" : "s"} logged)`];
  if (previous.length) {
    const before = previous.reduce((n, d) => n + d.total_min, 0) / previous.length;
    const diff = Math.round(avg - before);
    if (Math.abs(diff) >= 5) lines.push(diff < 0 ? `⬇️ ${duration(-diff * 60_000)} a day less than the week before. Nice.` : `⬆️ ${duration(diff * 60_000)} a day more than the week before.`);
  }
  const low = days.reduce((a, b) => (b.total_min < a.total_min ? b : a));
  const high = days.reduce((a, b) => (b.total_min > a.total_min ? b : a));
  if (days.length > 1) lines.push(`Lightest: ${dayLabel(low.day)} (${duration(low.total_min * 60_000)}) · Heaviest: ${dayLabel(high.day)} (${duration(high.total_min * 60_000)})`);
  if (goal) {
    const under = days.filter((d) => d.total_min <= goal).length;
    lines.push(`🎯 Under your ${duration(goal * 60_000)} goal on ${under} of ${days.length} days`);
  }
  for (const t of appTotals(apps).slice(0, 5)) lines.push(`• ${t.app}: ${duration((t.minutes / days.length) * 60_000)} a day`);
  return lines.join("\n");
}

// ---------- the walkthrough ----------

export type Device = "iphone" | "android";

export interface GuideStep {
  title: string;
  body: string;
}

/** Hand-holding steps for taking the screenshot, one screen at a time. */
export function screenGuide(device: Device, eveningHour: number): GuideStep[] {
  const send: GuideStep = {
    title: "Send it to me",
    body: [
      "1. Open **Discord**.",
      "2. Either **DM me** (tap my name → Message), or **reply** to the 📱 screen time message I post each evening.",
      "3. Tap the **+** (or the photo icon) next to the message box and pick the screenshot. You don't need to type anything.",
      "4. Send. In a few seconds I'll answer with your total and top apps, like: _📱 3h 12m · Top: Instagram 1h 05m, YouTube 48m_.",
      "",
      "If I read something wrong, just send the screenshot again; the newest one for a day wins.",
    ].join("\n"),
  };
  const habit: GuideStep = {
    title: "Make it a 10-second habit",
    body: [
      `Every evening at ${eveningHour}:00 I'll post a 📱 reminder with your check-in. That's your cue.`,
      "",
      "• Missed a day? Send yesterday's: on the Screen Time screen tap the **left arrow** (iPhone) or the bar for that day (Android) first. I read the date off the screen.",
      "• `/screentime week` shows your week with a chart. `/screentime goal` sets a daily goal.",
      "• Your screen time is **only shown to you** (and on your own printout), unless you post the screenshot in a shared channel yourself.",
      "• `/screentime off` stops the reminders; `/screentime forget` deletes everything.",
    ].join("\n"),
  };
  if (device === "iphone") {
    return [
      {
        title: "Turn on Screen Time (one time only)",
        body: [
          "1. Open the **Settings** app (the grey gear ⚙️).",
          "2. Scroll down a little and tap **Screen Time** (purple hourglass ⌛).",
          "3. If you see a button that says **Turn On App & Website Activity**, tap it and then tap **Turn On**. If you already see a bar chart, it's on. Skip ahead.",
          "",
          "_It starts counting from now, so tonight's numbers may be small. That's fine._",
        ].join("\n"),
      },
      {
        title: "Open today's numbers",
        body: [
          "1. **Settings → Screen Time**.",
          "2. Tap **See All App & Website Activity** (just under the bar chart).",
          "3. At the top, make sure **Day** is picked, not **Week**.",
          "4. You'll see today's total in big numbers, a bar chart, and below it **Most Used** with your apps.",
        ].join("\n"),
      },
      {
        title: "Take the screenshot",
        body: [
          "1. Scroll so the **big total** and the top of **Most Used** are both on the screen. (Scroll a bit if needed; I can take 2 or 3 screenshots in one message too.)",
          "2. Press the **side button** and the **volume up** button at the same time, then let go. The screen flashes.",
          "3. A little preview appears in the corner. You can ignore it; it's saved to Photos.",
          "",
          "💡 **Easier, no buttons:** Settings → Accessibility → Touch → **Back Tap** → Double Tap → **Screenshot**. Now two taps on the back of your phone takes a screenshot.",
        ].join("\n"),
      },
      send,
      habit,
    ];
  }
  return [
    {
      title: "Find Digital Wellbeing (one time only)",
      body: [
        "1. Open the **Settings** app (the gear ⚙️).",
        "2. Tap **Digital Wellbeing & parental controls**. (On Samsung it's **Digital Wellbeing and parental controls**, also in Settings.)",
        "3. If it asks you to set it up, tap through with **Next** / **Allow**. If you see a circle chart of today, it's ready.",
        "",
        "💡 Tap **Show icon in the app list** in there and it's one tap away next time.",
      ].join("\n"),
    },
    {
      title: "Open today's numbers",
      body: [
        "1. In Digital Wellbeing, tap the **circle chart** (or **Dashboard**).",
        "2. Make sure it says **Today** at the top.",
        "3. You'll see the total time and a list of apps with minutes next to each.",
      ].join("\n"),
    },
    {
      title: "Take the screenshot",
      body: [
        "1. Make sure the **total** and the top few **apps** are on the screen. (Two or three screenshots in one message are fine if the list is long.)",
        "2. Press the **power** button and **volume down** together, then let go. The screen flashes.",
      ].join("\n"),
    },
    send,
    habit,
  ];
}
