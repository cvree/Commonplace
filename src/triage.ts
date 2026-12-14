import { COLLECTIONS, emojiFor } from "./collections.js";
import type { Brain } from "./brain/brain.js";
import { parseJson } from "./brain/brain.js";
import { REPEATS, localNow, parseWhen, type Repeat } from "./time.js";

/** One message as the sorter sees it. */
export interface TriageInput {
  id: string;
  channel: string;
  author: string;
  content: string;
  attachments: string[];
  replyingTo?: string;
}

export const KINDS = [
  "note",
  "quote",
  "link",
  "idea",
  "task",
  "reminder",
  "event",
  "metric",
  "question",
  "chat",
] as const;
export type Kind = (typeof KINDS)[number];

export interface TriageItem {
  id: string;
  kind: Kind;
  collection: string; // a collection key, "other", or "none"
  title: string;
  summary: string;
  tags: string[];
  group: string;
  for_bot: boolean;
  remind_at: string;
  repeat: Repeat | "";
  reminder_text: string;
  event_at: string;
  event_minutes: number;
  metrics: { name: string; value: number; unit: string }[];
  /** "MM-DD" when the message says when someone's birthday is (group = the person). */
  birthday?: string;
}

const COLLECTION_KEYS = [...COLLECTIONS.map((c) => c.key), "other", "none"];

export const TRIAGE_SCHEMA = {
  type: "object",
  properties: {
    items: {
      type: "array",
      items: {
        type: "object",
        properties: {
          id: { type: "string" },
          kind: { type: "string", enum: [...KINDS] },
          collection: { type: "string", enum: COLLECTION_KEYS },
          title: { type: "string", description: "3-8 plain words naming the thing" },
          summary: { type: "string", description: "One short plain line, or empty if the title says it all" },
          tags: { type: "array", items: { type: "string" }, maxItems: 4 },
          group: { type: "string", description: "Person for gifts, project name for projects, otherwise empty" },
          for_bot: { type: "boolean", description: "True only if the message is asking the assistant to look something up or do something" },
          remind_at: { type: "string", description: "ISO 8601 with offset if a reminder/event has a time, else empty" },
          repeat: { type: "string", enum: ["", ...REPEATS] },
          reminder_text: { type: "string", description: "What to say when the reminder fires, else empty" },
          event_at: { type: "string", description: "For events: ISO 8601 start time with offset, else empty" },
          event_minutes: { type: "integer", description: "For events: length in minutes (default 60), else 0" },
          birthday: { type: "string", description: "MM-DD if the message says when someone's birthday is (put the person in group), else empty" },
          metrics: {
            type: "array",
            description: "Numbers worth charting over time, else empty",
            items: {
              type: "object",
              properties: {
                name: { type: "string", description: "short lowercase, e.g. skin score, sleep hours, mood, water cups, weight" },
                value: { type: "number" },
                unit: { type: "string", description: "e.g. /10, hours, cups, lb — or empty" },
              },
              required: ["name", "value", "unit"],
            },
          },
        },
        required: ["id", "kind", "collection", "title", "summary", "tags", "group", "for_bot", "remind_at", "repeat", "reminder_text", "event_at", "event_minutes", "birthday", "metrics"],
      },
    },
  },
  required: ["items"],
};

export function triagePrompt(messages: TriageInput[], timeZone: string, now = new Date()): string {
  const buckets = COLLECTIONS.map((c) => `- ${c.key}: ${c.hint}`).join("\n");
  const list = messages
    .map((m) =>
      JSON.stringify({
        id: m.id,
        channel: `#${m.channel}`,
        author: m.author,
        text: m.content.slice(0, 2000),
        attachments: m.attachments.length ? m.attachments : undefined,
        replying_to: m.replyingTo?.slice(0, 300),
      }),
    )
    .join("\n");
  return `Sort each Discord message below. Current time: ${localNow(timeZone, now)}.

Buckets:
${buckets}
- other: worth keeping but fits nowhere above
- none: small talk, reactions, "lol", "ok" — nothing to keep

Kinds: note, quote, link, idea, task (no time), reminder ("remind me", or a task with a time),
event (an appointment or plan with a time), metric (a measurement like "skin 6/10" or "slept 7h"),
question (asking for info), chat (small talk).

Rules:
- The channel name is a strong hint, but the message content wins.
- For reminders and events: fill remind_at in the user's time zone. Vague times: morning = 09:00,
  afternoon = 14:00, evening = 18:00, tonight = 20:00, no time given = 09:00.
- Events: event_at = when it starts; remind_at = 1 hour before. event_minutes = how long (guess 60).
- Metrics: pull out numbers someone would want to chart ("skin 6/10", "slept 7h", "mood 4/5", "2L water").
  Use the same name for the same thing every time. Skin check-ins with a rating → "skin score".
- Spending: "groceries 84", "spent 40 on gas" → money, with a metric like "spending" in dollars.
- Birthdays: "Mom's birthday is March 3" → people, group = the person, birthday = "03-03".
- Moods: "mood 3/10" or "feeling low" → mood (with a "mood" metric if there's a number).
- Only set for_bot when the message clearly asks the assistant (e.g. "what was that serum I saved?",
  "@bot", "remind me"). People talking to each other are NOT for_bot.
- Titles: plain words, no emojis, no jargon.

Messages (one JSON object per line):
${list}`;
}

export async function triage(brain: Brain, messages: TriageInput[], timeZone: string, background = false): Promise<TriageItem[]> {
  if (messages.length === 0) return [];
  const text = await brain.generate({
    tier: "fast",
    input: triagePrompt(messages, timeZone),
    json: TRIAGE_SCHEMA,
    background,
  });
  const { items } = parseJson<{ items: TriageItem[] }>(text);
  const known = new Set(messages.map((m) => m.id));
  return items.filter((i) => known.has(i.id)).map(normalize);
}

function normalize(i: TriageItem): TriageItem {
  return {
    ...i,
    kind: (KINDS as readonly string[]).includes(i.kind) ? i.kind : "note",
    collection: COLLECTION_KEYS.includes(i.collection) ? i.collection : "other",
    title: (i.title ?? "").trim().slice(0, 120),
    summary: (i.summary ?? "").trim().slice(0, 400),
    tags: (i.tags ?? []).map((t) => t.toLowerCase().trim()).filter(Boolean).slice(0, 4),
    group: (i.group ?? "").trim(),
    for_bot: Boolean(i.for_bot),
    repeat: REPEATS.includes(i.repeat as Repeat) ? i.repeat : "",
    event_at: i.event_at ?? "",
    event_minutes: Number.isFinite(i.event_minutes) && i.event_minutes > 0 ? Math.min(i.event_minutes, 24 * 60) : 60,
    birthday: /^(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.test(i.birthday ?? "") ? i.birthday : "",
    metrics: (i.metrics ?? [])
      .filter((m) => m && typeof m.value === "number" && Number.isFinite(m.value) && m.name)
      .map((m) => ({ name: m.name.toLowerCase().trim().slice(0, 40), value: m.value, unit: (m.unit ?? "").trim().slice(0, 12) }))
      .slice(0, 6),
  };
}

/** What the bot should do with a sorted message. Pure, so it's easy to test. */
export interface Plan {
  keep: boolean;
  react: string | null;
  reminder: { at: number; text: string; repeat: Repeat | null } | null;
  answer: boolean;
  /** A calendar-worthy event (offered as an "Add to Google Calendar" button). */
  event: { start: number; end: number; title: string } | null;
}

export function planFor(item: TriageItem, now = Date.now()): Plan {
  const keep = item.collection !== "none" && item.kind !== "chat";
  let reminder: Plan["reminder"] = null;
  if (item.kind === "reminder" || item.kind === "event") {
    const at = parseWhen(item.remind_at);
    if (at && (at > now - 60_000 || item.repeat)) {
      reminder = { at, text: item.reminder_text || item.title, repeat: item.repeat || null };
    }
  }
  const answer = item.for_bot && item.kind === "question";
  const start = item.kind === "event" ? parseWhen(item.event_at) : null;
  const event = start && start > now ? { start, end: start + item.event_minutes * 60_000, title: item.title } : null;
  const react = reminder ? "⏰" : keep && !answer ? (item.metrics.length ? "📈" : emojiFor(item.collection)) : null;
  return { keep, react, reminder, answer, event };
}
