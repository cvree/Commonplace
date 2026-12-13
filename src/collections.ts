import type { ChannelMode } from "./db.js";

/** The buckets things get filed into. Each maps to a channel when one exists. */
export interface Collection {
  key: string;
  label: string;
  emoji: string;
  /** Channel names that count as this collection's home (first one is used when creating). */
  channelNames: string[];
  /** What the AI should file here. */
  hint: string;
  /** Group the living list by this field (e.g. person for gift ideas). */
  groupBy?: string;
}

export const COLLECTIONS: Collection[] = [
  { key: "videos", label: "Videos", emoji: "🎬", channelNames: ["videos", "youtube", "instagram", "reels", "watch-later"], hint: "YouTube/Instagram/TikTok links and video notes" },
  { key: "quotes", label: "Quotes", emoji: "💬", channelNames: ["quotes", "quote"], hint: "quotes, lines, lyrics, sayings worth keeping" },
  { key: "reading", label: "Reading", emoji: "📖", channelNames: ["reading", "articles", "books"], hint: "articles, books, posts to read" },
  { key: "gifts", label: "Gift ideas", emoji: "🎁", channelNames: ["gift-ideas", "gifts"], hint: "gift ideas for specific people (set group to the person)", groupBy: "person" },
  { key: "schedule", label: "This week", emoji: "📅", channelNames: ["this-week", "schedule", "weekly-schedule", "calendar"], hint: "plans, appointments, weekly schedule" },
  { key: "projects", label: "Projects", emoji: "🛠️", channelNames: ["projects", "future-projects"], hint: "project ideas, plans and decisions (set group to the project name)", groupBy: "project" },
  { key: "ideas", label: "Ideas", emoji: "💡", channelNames: ["ideas", "thoughts"], hint: "loose ideas and thoughts that aren't a project yet" },
  { key: "skin", label: "Skin", emoji: "🧴", channelNames: ["skin", "skincare"], hint: "skin check-ins, products, routines, reactions" },
  { key: "health", label: "Health", emoji: "💪", channelNames: ["health", "fitness", "sleep"], hint: "health, workouts, sleep, food, symptoms, meds" },
  { key: "relationship", label: "Us", emoji: "💛", channelNames: ["us", "relationship", "date-ideas"], hint: "relationship thoughts, date ideas, things about each other" },
  { key: "todo", label: "To-do", emoji: "✅", channelNames: ["todo", "to-do", "tasks"], hint: "tasks and errands without a specific time" },
  { key: "journal", label: "Journal", emoji: "📓", channelNames: ["journal", "diary"], hint: "personal reflections" },
];

export const OTHER = { key: "other", label: "Other", emoji: "📌" };

export function collection(key: string): Collection | undefined {
  return COLLECTIONS.find((c) => c.key === key);
}

export function emojiFor(key: string): string {
  return collection(key)?.emoji ?? OTHER.emoji;
}

/** Which collection a channel name belongs to, if any. */
export function collectionForChannel(name: string): string | null {
  const n = name.toLowerCase().replace(/^[^a-z0-9]+/, "");
  for (const c of COLLECTIONS) {
    if (c.channelNames.some((alias) => n === alias || n.endsWith(`-${alias}`) || n.startsWith(`${alias}-`))) {
      return c.key;
    }
  }
  return null;
}

/** Channels that sound private start in "save" mode: kept and searchable, never sent to the AI. */
export function defaultModeFor(name: string): ChannelMode {
  return /journal|diary|private|therapy|vent|secret/i.test(name) ? "save" : "full";
}

/** Channels where people chat or dump things; filed items get a copy in their proper home. */
export function isInboxLike(name: string): boolean {
  return /inbox|general|dump|drop|random|misc|chat/i.test(name);
}
