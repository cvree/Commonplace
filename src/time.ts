// Small time helpers that respect the configured time zone.

/** e.g. "-08:00" for Los Angeles in winter. */
export function utcOffset(timeZone: string, at = new Date()): string {
  const part = new Intl.DateTimeFormat("en-US", { timeZone, timeZoneName: "longOffset" })
    .formatToParts(at)
    .find((p) => p.type === "timeZoneName")?.value;
  const m = part?.match(/GMT([+-]\d{2}):?(\d{2})?/);
  return m ? `${m[1]}:${m[2] ?? "00"}` : "+00:00";
}

/** Local time as ISO with offset, e.g. "2026-12-13T14:05:00-08:00 (Sunday)". */
export function localNow(timeZone: string, at = new Date()): string {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat("en-CA", {
      timeZone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hourCycle: "h23",
      weekday: "long",
    })
      .formatToParts(at)
      .map((x) => [x.type, x.value]),
  );
  return `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}:${p.second}${utcOffset(timeZone, at)} (${p.weekday})`;
}

/** Local hour (0-23), minute and weekday (0 = Sunday). */
export function localClock(timeZone: string, at = new Date()): { hour: number; minute: number; weekday: number; date: string } {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat("en-CA", {
      timeZone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
      weekday: "short",
    })
      .formatToParts(at)
      .map((x) => [x.type, x.value]),
  );
  const days = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
  return { hour: Number(p.hour), minute: Number(p.minute), weekday: days.indexOf(p.weekday!), date: `${p.year}-${p.month}-${p.day}` };
}

export type Repeat = "daily" | "weekdays" | "weekly" | "monthly" | "yearly";
export const REPEATS: Repeat[] = ["daily", "weekdays", "weekly", "monthly", "yearly"];

/** Next time a repeating reminder should fire after `from`. */
export function nextRepeat(from: number, repeat: Repeat): number {
  const d = new Date(from);
  switch (repeat) {
    case "daily":
      return from + 86_400_000;
    case "weekly":
      return from + 7 * 86_400_000;
    case "weekdays": {
      let next = from + 86_400_000;
      while ([0, 6].includes(new Date(next).getUTCDay())) next += 86_400_000;
      return next;
    }
    case "monthly": {
      d.setUTCMonth(d.getUTCMonth() + 1);
      return d.getTime();
    }
    case "yearly": {
      d.setUTCFullYear(d.getUTCFullYear() + 1);
      return d.getTime();
    }
  }
}

/** Parse an ISO time from the AI; returns null if missing or nonsense. */
export function parseWhen(iso: string | null | undefined): number | null {
  if (!iso) return null;
  const t = Date.parse(iso);
  return Number.isNaN(t) ? null : t;
}

/** Discord renders <t:...> in each reader's own time zone. */
export function discordTime(ms: number, style: "f" | "R" | "F" | "t" = "f"): string {
  return `<t:${Math.floor(ms / 1000)}:${style}>`;
}
