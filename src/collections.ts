import type { ChannelMode } from "./db.js";

/**
 * Life areas. The seven from the life-systems chart, plus two hubs:
 * HQ (where you drop things and check in) and Goals (where you're headed).
 * Every channel and every saved thing belongs to exactly one.
 */
export const AREA_KEYS = ["hq", "goals", "body", "heart", "mind", "people", "work", "money", "home"] as const;
export type AreaKey = (typeof AREA_KEYS)[number];

export interface Area {
  key: AreaKey;
  /** The Discord category name. */
  category: string;
  emoji: string;
  label: string;
  /** The name on the life-systems chart (null for the two hubs). */
  chartName: string | null;
  /** One plain line: what lives here. */
  blurb: string;
  /** The channel the gardener creates if this area has none. */
  starter: { name: string; collection: string | null; topic: string };
}

export const AREAS: Area[] = [
  { key: "hq", category: "🧭 HQ", emoji: "🧭", label: "HQ", chartName: null, blurb: "Drop things, check in, ask.", starter: { name: "inbox", collection: null, topic: "Drop anything here. I'll sort it." } },
  { key: "goals", category: "🎯 Goals", emoji: "🎯", label: "Goals", chartName: null, blurb: "Where you're headed and the life you want.", starter: { name: "goals", collection: "goals", topic: "Life goals and the life you want. I'll bring them up in reviews." } },
  { key: "body", category: "💪 Body", emoji: "💪", label: "Body", chartName: "Physical Health", blurb: "Sleep, food, movement, skin, checkups.", starter: { name: "health", collection: "health", topic: "Sleep, workouts, water, symptoms. Numbers get charted." } },
  { key: "heart", category: "💛 Heart", emoji: "💛", label: "Heart", chartName: "Emotions", blurb: "Moods, music that moves you, faith.", starter: { name: "mood", collection: "mood", topic: "How you feel, and songs that lift you." } },
  { key: "mind", category: "🧠 Mind", emoji: "🧠", label: "Mind", chartName: "Mind", blurb: "Learning, quotes, reading, decisions.", starter: { name: "learning", collection: "learning", topic: "Things you learned. Words, facts, lessons." } },
  { key: "people", category: "👥 People", emoji: "👥", label: "People", chartName: "Relationships", blurb: "Birthdays, gifts, what people like, us.", starter: { name: "people", collection: "people", topic: "Notes about people, birthdays, check-ins." } },
  { key: "work", category: "💼 Work", emoji: "💼", label: "Work", chartName: "Career", blurb: "Jobs, school, projects, weekly wins.", starter: { name: "projects", collection: "projects", topic: "Projects, plans and decisions." } },
  { key: "money", category: "💵 Money", emoji: "💵", label: "Money", chartName: "Money", blurb: "Budget, bills, subscriptions, saving.", starter: { name: "money", collection: "money", topic: "Spending, bills, subscriptions. Never post card numbers or passwords." } },
  { key: "home", category: "🏠 Home", emoji: "🏠", label: "Home", chartName: "Environment", blurb: "Tidy spaces, wardrobe, packing, digital clutter.", starter: { name: "home", collection: "home", topic: "Home resets, wardrobe, packing, fixing things." } },
];

export function area(key: string): Area | undefined {
  return AREAS.find((a) => a.key === key);
}

/** The buckets things get filed into. Each maps to a channel when one exists. */
export interface Collection {
  key: string;
  label: string;
  emoji: string;
  area: AreaKey;
  /** Words that, found in a channel's name, mark it as this collection's home. */
  channelNames: string[];
  /** What the AI should file here. */
  hint: string;
  /** Group the living list by this field (e.g. person for gift ideas). */
  groupBy?: string;
}

// Order matters for matching channel names: more specific buckets come first.
export const COLLECTIONS: Collection[] = [
  { key: "todo", label: "To-do", emoji: "✅", area: "hq", channelNames: ["todo", "to-do", "tasks", "task", "chores", "errands"], hint: "tasks and errands without a specific time" },
  { key: "schedule", label: "This week", emoji: "📅", area: "hq", channelNames: ["this-week", "schedule", "calendar", "planner", "week"], hint: "plans, appointments, weekly and work schedules" },
  { key: "gifts", label: "Gift ideas", emoji: "🎁", area: "people", channelNames: ["gift-ideas", "gifts", "gift"], hint: "gift ideas for specific people (set group to the person)", groupBy: "person" },
  { key: "relationship", label: "Us", emoji: "💛", area: "people", channelNames: ["us", "relationship", "relationships", "date-ideas", "dates", "date-night", "couple"], hint: "relationship thoughts and advice, date ideas, things about each other" },
  { key: "people", label: "People", emoji: "👥", area: "people", channelNames: ["people", "friends", "family", "birthdays", "contacts", "inner-circle"], hint: "notes about specific people: what's going on with them, birthdays, check-ins (set group to the person)", groupBy: "person" },
  { key: "tastes", label: "Tastes", emoji: "✨", area: "people", channelNames: ["tastes", "taste", "likes", "like", "wishlist", "favorites", "favourites", "merch", "style"], hint: "what someone likes: styles, favorite things, merch, wishlists (set group to the person)", groupBy: "person" },
  { key: "goals", label: "Goals", emoji: "🎯", area: "goals", channelNames: ["goals", "goal", "vision", "bucket-list", "dreams", "beautiful-life"], hint: "life goals, self-improvement goals, the life you want" },
  { key: "skin", label: "Skin", emoji: "🧴", area: "body", channelNames: ["skin", "skincare"], hint: "skin check-ins, products, routines, reactions" },
  { key: "meals", label: "Meals", emoji: "🍽️", area: "body", channelNames: ["meals", "meal", "cooking", "recipes", "recipe", "food", "carnivore", "diet", "nutrition", "grocery", "groceries"], hint: "recipes, meal plans, food to make, groceries, what you ate, nutrition info" },
  { key: "health", label: "Health", emoji: "💪", area: "body", channelNames: ["health", "fitness", "workout", "workouts", "gym", "sleep", "body", "weight", "meds", "habit", "habits", "steps", "water"], hint: "health, workouts, sleep, water, symptoms, meds, doctor visits, body tracking" },
  { key: "mood", label: "Mood", emoji: "🎵", area: "heart", channelNames: ["mood", "emotions", "feelings", "songs", "music", "playlist", "vibes"], hint: "how someone feels, moods, songs and media that moved them" },
  { key: "faith", label: "Faith", emoji: "🙏", area: "heart", channelNames: ["faith", "prayers", "prayer", "scripture", "bible", "church", "gratitude", "devotional"], hint: "prayers, scripture, gratitude, faith" },
  { key: "journal", label: "Journal", emoji: "📓", area: "heart", channelNames: ["journal", "diary"], hint: "personal reflections" },
  { key: "decisions", label: "Decisions", emoji: "⚖️", area: "mind", channelNames: ["decisions", "decision"], hint: "a big choice someone made or is weighing, and why (decision journal)" },
  { key: "quotes", label: "Quotes", emoji: "💬", area: "mind", channelNames: ["quotes", "quote", "advice", "sayings"], hint: "quotes, lines, lyrics, advice and sayings worth keeping" },
  { key: "reading", label: "Reading", emoji: "📖", area: "mind", channelNames: ["reading", "articles", "books", "book"], hint: "articles, books, posts to read" },
  { key: "videos", label: "Videos", emoji: "🎬", area: "mind", channelNames: ["videos", "youtube", "instagram", "reels", "watch-later", "tiktok"], hint: "YouTube/Instagram/TikTok links and video notes" },
  { key: "learning", label: "Learning", emoji: "🧠", area: "mind", channelNames: ["learning", "learn", "vocab", "words", "science", "informative", "youtubers", "courses", "course", "politics", "news", "facts", "til", "ai-school", "study"], hint: "things learned: words, facts, lessons, courses, creators worth learning from" },
  { key: "ideas", label: "Ideas", emoji: "💡", area: "mind", channelNames: ["ideas", "thoughts", "brainstorm"], hint: "loose ideas and thoughts that aren't a project yet" },
  { key: "wins", label: "Wins", emoji: "🏆", area: "work", channelNames: ["wins", "highlights", "brag", "brags", "accomplishments"], hint: "wins and highlights worth remembering (Friday highlights)" },
  { key: "career", label: "Career", emoji: "💼", area: "work", channelNames: ["career", "jobs", "job", "school", "schools", "certs", "certificates", "certifications", "resume", "linkedin", "interviews", "internships", "work"], hint: "jobs, school, applications, certificates, resume, work life" },
  { key: "projects", label: "Projects", emoji: "🛠️", area: "work", channelNames: ["projects", "project", "proj", "builds", "future-projects"], hint: "project ideas, plans and decisions (set group to the project name)", groupBy: "project" },
  { key: "money", label: "Money", emoji: "💵", area: "money", channelNames: ["money", "budget", "bills", "finance", "finances", "savings", "subscriptions", "spending", "invest", "investing"], hint: "spending, budget, bills, subscriptions, savings, purchases" },
  { key: "home", label: "Home", emoji: "🏠", area: "home", channelNames: ["home", "house", "apartment", "cleaning", "wardrobe", "closet", "clothes", "packing", "room", "decor", "fix-it", "repairs"], hint: "home and room, cleaning, organizing, wardrobe, packing, repairs, digital tidying" },
];

export const OTHER = { key: "other", label: "Other", emoji: "📌" };

export function collection(key: string): Collection | undefined {
  return COLLECTIONS.find((c) => c.key === key);
}

export function emojiFor(key: string): string {
  return collection(key)?.emoji ?? OTHER.emoji;
}

export function areaOfCollection(key: string | null | undefined): AreaKey | null {
  return (key && collection(key)?.area) || null;
}

/** "📚-Quotes to Quote!" → ["quotes", "to", "quote"], plus the joined form for multi-word aliases. */
function tokens(name: string): { words: string[]; joined: string } {
  const words = name
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  return { words, joined: words.join("-") };
}

function matches(name: string, alias: string): boolean {
  const { words, joined } = tokens(name);
  if (alias.includes("-")) return joined === alias || joined.startsWith(`${alias}-`) || joined.endsWith(`-${alias}`) || joined.includes(`-${alias}-`);
  return words.includes(alias);
}

/** Which collection a channel name belongs to, if any. */
export function collectionForChannel(name: string): string | null {
  // Multi-word aliases first ("gift-ideas", "ai-school"), so they beat a looser single word.
  for (const c of COLLECTIONS) if (c.channelNames.some((a) => a.includes("-") && matches(name, a))) return c.key;
  for (const c of COLLECTIONS) if (c.channelNames.some((a) => !a.includes("-") && matches(name, a))) return c.key;
  return null;
}

/** Channels the bot itself uses, which always live in HQ. */
export const HQ_CHANNELS = ["welcome-to-dodo", "inbox", "today", "ask", "reminders", "weekly-review", "weekly-recap", "reviews", "bot-log"];

/** Channels that sound private start in "save" mode: kept and searchable, never sent to the AI. */
export function defaultModeFor(name: string): ChannelMode {
  if (name === "welcome-to-dodo") return "off"; // Dodo's own guide; nothing to save
  return /journal|diary|private|therapy|vent|secret/i.test(name) ? "save" : "full";
}

/** Channels where people chat or dump things; filed items get a copy in their proper home. */
export function isInboxLike(name: string): boolean {
  return /inbox|general|dump|drop|random|misc|chat/i.test(name);
}
