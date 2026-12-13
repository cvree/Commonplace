import type { Brain } from "./brain/brain.js";
import type { Reminder, Store } from "./db.js";
import { collection } from "./collections.js";
import { localNow } from "./time.js";

const WEEK = 7 * 86_400_000;

/** Facts for the weekly review, grouped by bucket. Only AI-readable channels are included. */
export function reviewFacts(
  store: Store,
  guildId: string,
  aiChannels: Set<string>,
  now = Date.now(),
): { lines: string[]; counts: Record<string, number> } {
  const entries = store.entriesSince(guildId, now - WEEK).filter((e) => aiChannels.has(e.channel_id));
  const counts: Record<string, number> = {};
  const lines: string[] = [];
  for (const e of entries) {
    counts[e.collection] = (counts[e.collection] ?? 0) + 1;
    const label = collection(e.collection)?.label ?? e.collection;
    lines.push(`[${label}] ${e.author_name}: ${e.title}${e.summary ? ` — ${e.summary}` : ""}${e.group_key ? ` (for ${e.group_key})` : ""}`);
  }
  return { lines: lines.slice(-120), counts };
}

export async function weeklyReview(
  brain: Brain,
  store: Store,
  guildId: string,
  aiChannels: Set<string>,
  upcoming: Reminder[],
  timeZone: string,
  calendar = "",
): Promise<string> {
  const { lines, counts } = reviewFacts(store, guildId, aiChannels);
  if (lines.length === 0 && upcoming.length === 0 && !calendar) {
    return "🗓️ **Weekly review**\nQuiet week — nothing saved. Your future self is suspiciously well rested.";
  }
  const countLine = Object.entries(counts)
    .sort((a, b) => b[1] - a[1])
    .map(([k, n]) => `${collection(k)?.emoji ?? "📌"} ${n} ${collection(k)?.label ?? k}`)
    .join(" · ");
  const next = upcoming
    .slice(0, 15)
    .map((r) => `- ${new Date(r.due_at).toISOString()} ${r.text}`)
    .join("\n");

  const text = await brain.generate({
    tier: "smart",
    system: `Write the household's weekly review for Discord. Use these sections, skip any that would be empty:
**🗓️ The week in one line**
**⭐ Highlights** (3-6 bullets: the most useful or interesting things saved, by whom)
**🧴 Body check** (only if skin/health entries exist: trends, what seemed to help or hurt)
**🧩 Loose ends** (tasks or ideas that need a decision)
**📅 Coming up** (from reminders and calendars, use weekday + time, say whose)
**👉 One nudge** (one specific, doable suggestion for next week)
Under 1500 characters. Plain words only.`,
    input: `Now: ${localNow(timeZone)}
Counts: ${countLine || "none"}

Saved this week:
${lines.join("\n") || "(nothing)"}

Upcoming reminders (UTC):
${next || "(none)"}

Calendars, next 7 days:
${calendar || "(none connected)"}`,
  });
  return `${countLine ? `_${countLine}_\n` : ""}${text}`.slice(0, 1990);
}
