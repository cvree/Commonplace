import { AREAS, area as areaOf, collection as collectionOf, isInboxLike, type AreaKey } from "./collections.js";
import { filterGarden, sectionPicked, type Pick } from "./pick.js";
import { ARCHIVE, planGarden, renderGarden, planIsEmpty, sectionCategoryName, type GardenOptions, type GardenPlan, type GCategory, type GChannel, type Member, type Section } from "./garden.js";

/**
 * The optimizer: the gardener plus a redesign built around what people actually use.
 * It reads how many messages each channel got lately, puts the busiest areas at the top,
 * gives the busiest areas the channels they're missing, tidies names into one clean style,
 * fills empty channel topics, and keeps a pinned server guide in HQ.
 * Like the gardener it only proposes, never deletes a used channel, never changes who can see what, and one tap undoes it.
 */

export const WINDOW_DAYS = 90;
export const GUIDE_CHANNEL = "server-guide";
/** How many of the busiest areas get new channels, and how many each. */
const GROW_AREAS = 3;
const GROW_PER_AREA = 2;

/** Channels worth having once an area is busy. Each name files itself into its collection. */
export const GROWTH: Record<AreaKey, { name: string; collection: string; topic: string }[]> = {
  hq: [
    { name: "todo", collection: "todo", topic: "Tasks and errands. I keep a live list pinned here." },
    { name: "this-week", collection: "schedule", topic: "Plans, appointments and this week's schedule." },
  ],
  goals: [
    { name: "goals", collection: "goals", topic: "Life goals and the life you want. I bring them up in reviews." },
    { name: "bucket-list", collection: "goals", topic: "Things to do, see and try someday." },
  ],
  body: [
    { name: "health", collection: "health", topic: "Sleep, workouts, water, symptoms. Numbers get charted." },
    { name: "meals", collection: "meals", topic: "Recipes, meal plans and groceries." },
    { name: "skincare", collection: "skin", topic: "Skin check-ins, products and routines." },
  ],
  heart: [
    { name: "mood", collection: "mood", topic: "How you feel, and songs that lift you." },
    { name: "gratitude", collection: "faith", topic: "Gratitude, prayers and the good stuff." },
  ],
  mind: [
    { name: "learning", collection: "learning", topic: "Things you learned. Words, facts, lessons." },
    { name: "reading", collection: "reading", topic: "Articles and books to read, and notes on them." },
    { name: "ideas", collection: "ideas", topic: "Loose ideas that aren't a project yet." },
    { name: "quotes", collection: "quotes", topic: "Quotes, lyrics and advice worth keeping." },
  ],
  people: [
    { name: "people", collection: "people", topic: "Notes about people, birthdays and check-ins." },
    { name: "gift-ideas", collection: "gifts", topic: "Gift ideas, grouped by person." },
  ],
  work: [
    { name: "projects", collection: "projects", topic: "Projects, plans and decisions." },
    { name: "career", collection: "career", topic: "Jobs, school, applications and certificates." },
    { name: "wins", collection: "wins", topic: "Wins worth remembering. They show up in the weekly review." },
  ],
  money: [
    { name: "money", collection: "money", topic: "Spending, bills and savings. Never post card numbers or passwords." },
    { name: "subscriptions", collection: "money", topic: "What you pay for every month, and when it renews." },
  ],
  home: [
    { name: "home", collection: "home", topic: "Home resets, cleaning and fixing things." },
    { name: "packing", collection: "home", topic: "Packing lists for trips." },
  ],
};

/** A one-line topic for a channel that has none, from what it holds. */
export const TOPICS: Record<string, string> = {
  todo: "Tasks and errands. I keep a live list pinned here.",
  schedule: "Plans, appointments and this week's schedule.",
  gifts: "Gift ideas, grouped by person.",
  relationship: "Us: date ideas, notes and things about each other.",
  people: "Notes about people, birthdays and check-ins.",
  tastes: "What people like: styles, favorites and wishlists.",
  goals: "Goals and the life you want. I bring them up in reviews.",
  skin: "Skin check-ins, products and routines.",
  meals: "Recipes, meal plans and groceries.",
  health: "Sleep, workouts, water, symptoms. Numbers get charted.",
  mood: "How you feel, and songs that lift you.",
  faith: "Prayers, scripture and gratitude.",
  journal: "Personal reflections.",
  decisions: "Big choices and why you made them.",
  quotes: "Quotes, lyrics and advice worth keeping.",
  reading: "Articles and books to read, and notes on them.",
  videos: "Videos to watch and notes on them.",
  learning: "Things you learned. Words, facts, lessons.",
  ideas: "Loose ideas that aren't a project yet.",
  wins: "Wins worth remembering. They show up in the weekly review.",
  career: "Jobs, school, applications and certificates.",
  projects: "Projects, plans and decisions.",
  money: "Spending, bills and savings. Never post card numbers or passwords.",
  home: "Home resets, wardrobe, packing and repairs.",
};

const HQ_TOPICS: Record<string, string> = {
  inbox: "Drop anything here. I'll sort it.",
  today: "Your daily check-ins, reminders and the Sunday review.",
  ask: "Ask me anything about what you've saved.",
};

/**
 * One clean style for channel names: lowercase words joined by hyphens, no emoji or decorations
 * (the category carries the emoji). "📚┃Quotes to Quote!" → "quotes-to-quote".
 */
export function tidyName(name: string): string {
  const clean = name
    .normalize("NFKC")
    .toLowerCase()
    .replace(/['’]/g, "")
    .replace(/[^\p{L}\p{N}]+/gu, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 100);
  return clean || name;
}

export interface AreaUse {
  section: Section;
  messages: number;
  /** 0 to 1, of all messages in live sections. */
  share: number;
}

export interface OptimizePlan {
  /** Moves, renames, new channels, archive and order, carried out by the gardener's apply. */
  garden: GardenPlan;
  ranking: AreaUse[];
  /** New channels added because their area is busy. */
  grown: { name: string; section: Section }[];
  topics: { channelId: string; name: string; topic: string; section: Section }[];
  /** Write or refresh the pinned map in #server-guide. */
  guide: boolean;
  /** Messages counted per channel, for ordering channels inside a category. */
  counts: Map<string, number>;
  basis: "you" | "everyone";
  windowDays: number;
}

export interface OptimizeInput {
  channels: GChannel[];
  categories: GCategory[];
  members: Member[];
  /** Current channel topics (null or "" = none). */
  topics: Map<string, string | null>;
  /** Messages per channel over the window. */
  counts: Map<string, number>;
  basis: "you" | "everyone";
  garden?: GardenOptions;
}

const isArea = (s: Section): s is AreaKey => !!areaOf(s);

export function planOptimize(input: OptimizeInput): OptimizePlan {
  const { channels, categories, members, counts } = input;
  const original = new Map(channels.map((c) => [c.id, c.name]));
  const taken = new Set(channels.map((c) => c.name.toLowerCase()));

  // 1. Clean names first, so the gardener plans with them. Skip a clean name that another channel already has.
  const tidied = new Map<string, string>();
  for (const ch of channels) {
    if ((ch.kind !== "text" && ch.kind !== "forum") || ch.pinned) continue;
    const to = tidyName(ch.name);
    if (to === ch.name || taken.has(to)) continue;
    taken.add(to);
    tidied.set(ch.id, to);
  }
  const garden = planGarden(
    channels.map((c) => (tidied.has(c.id) ? { ...c, name: tidied.get(c.id)! } : c)),
    categories,
    members,
    input.garden,
  );
  for (const r of garden.renames) r.from = original.get(r.channelId) ?? r.from;
  for (const [channelId, to] of tidied) {
    if (!garden.renames.some((r) => r.channelId === channelId)) garden.renames.push({ channelId, from: original.get(channelId)!, to });
  }
  for (const u of garden.unsure) u.name = original.get(u.channelId) ?? u.name;

  // 2. How busy each section is.
  const live = garden.placements.filter((p) => p.section !== "archive");
  const bySection = new Map<Section, number>();
  for (const p of live) bySection.set(p.section, (bySection.get(p.section) ?? 0) + (counts.get(p.channelId) ?? 0));
  const total = [...bySection.values()].reduce((a, b) => a + b, 0);
  const ranking: AreaUse[] = [...bySection.entries()]
    .filter(([, n]) => n > 0)
    .map(([section, messages]) => ({ section, messages, share: total ? messages / total : 0 }))
    .sort((a, b) => b.messages - a.messages);

  // 3. The busiest areas get the channels they're missing.
  const grown: OptimizePlan["grown"] = [];
  const hasCollection = (section: Section, coll: string) =>
    live.some((p) => p.section === section && p.collection === coll) || garden.creates.some((c) => c.section === section && c.collection === coll);
  const busiest = ranking.filter((r) => isArea(r.section)).slice(0, GROW_AREAS);
  for (const { section } of busiest) {
    let added = 0;
    for (const g of GROWTH[section as AreaKey]) {
      if (added >= GROW_PER_AREA) break;
      if (taken.has(g.name) || hasCollection(section, g.collection)) continue;
      taken.add(g.name);
      garden.creates.push({ name: g.name, section, collection: g.collection, mode: "full", topic: g.topic });
      grown.push({ name: g.name, section });
      added++;
    }
  }

  // 4. A pinned map of the server, at the top of HQ.
  if (!taken.has(GUIDE_CHANNEL)) {
    garden.creates.push({ name: GUIDE_CHANNEL, section: "hq", collection: null, mode: "off", topic: "Map of this server: what each section is for. Kept up to date by Dodo." });
  }

  // 5. Busiest areas first. HQ stays on top; private categories and the archive stay at the bottom.
  const used = new Set(garden.order);
  for (const c of garden.creates) used.add(c.section);
  const use = (s: Section) => bySection.get(s) ?? 0;
  const areaRank = (s: Section) => AREAS.findIndex((a) => a.key === s);
  const areas = [...used].filter((s) => isArea(s) && s !== "hq").sort((a, b) => use(b) - use(a) || areaRank(a) - areaRank(b));
  garden.order = [
    ...(used.has("hq") ? (["hq"] as Section[]) : []),
    ...areas,
    ...[...used].filter((s) => s.startsWith("private:")),
    ...(used.has("archive") ? (["archive"] as Section[]) : []),
  ];

  // 6. Empty topics get a plain line about what the channel holds.
  const topics: OptimizePlan["topics"] = [];
  const byId = new Map(channels.map((c) => [c.id, c]));
  for (const p of live) {
    const ch = byId.get(p.channelId);
    if (!ch || (input.topics.get(p.channelId) ?? "").trim()) continue;
    const name = garden.renames.find((r) => r.channelId === p.channelId)?.to ?? p.name;
    const topic = HQ_TOPICS[name] ?? (p.collection ? TOPICS[p.collection] : undefined) ?? (isInboxLike(name) ? "Chat and drop anything. I'll file what's worth keeping." : undefined);
    if (topic) topics.push({ channelId: p.channelId, name, topic, section: p.section });
  }

  return { garden, ranking, grown, topics, guide: true, counts, basis: input.basis, windowDays: WINDOW_DAYS };
}

/** Only the picked parts and areas. */
export function filterOptimize(plan: OptimizePlan, pick: Pick, members: Member[]): OptimizePlan {
  const guide = pick.parts.has("guide");
  const garden = filterGarden(plan.garden, pick, members);
  // The guide channel comes with the guide, whatever else is picked.
  const guideCreate = plan.garden.creates.find((c) => c.name === GUIDE_CHANNEL);
  garden.creates = garden.creates.filter((c) => c.name !== GUIDE_CHANNEL);
  if (guide && guideCreate) garden.creates.push(guideCreate);
  const made = new Set(garden.creates.map((c) => c.name));
  return {
    ...plan,
    garden,
    grown: plan.grown.filter((g) => made.has(g.name)),
    topics: pick.parts.has("topics") ? plan.topics.filter((t) => sectionPicked(t.section, pick)) : [],
    guide,
  };
}

/** Nothing to do at all? */
export function optimizeIsEmpty(plan: OptimizePlan): boolean {
  return planIsEmpty(plan.garden) && !plan.topics.length && !plan.guide;
}

/** Order inside a category: the guide, then HQ's own channels, then busiest first. */
export function channelRank(plan: OptimizePlan): (id: string, name: string) => number {
  const fixed = [GUIDE_CHANNEL, "inbox", "today", "ask"];
  return (id, name) => {
    const i = fixed.indexOf(name);
    if (i !== -1) return -1e12 + i;
    if (isInboxLike(name)) return -1e12 + 1;
    return -(plan.counts.get(id) ?? 0);
  };
}

function pct(n: number): string {
  return `${Math.round(n * 100)}%`;
}

/** The preview people approve. Fits in one Discord message. */
export function renderOptimize(plan: OptimizePlan, members: Member[], channelNames: Map<string, string>, extra?: string | null): string {
  const lines = ["🚀 **Here's how I'd redesign the server around what you use.**"];
  const who = plan.basis === "you" ? "your messages" : "everyone's messages";
  if (plan.ranking.length) {
    const top = plan.ranking.slice(0, 4).map((r) => `${sectionCategoryName(r.section, members)} ${pct(r.share)}`);
    lines.push(`Most used, last ${plan.windowDays} days (${who}): ${top.join(" · ")}`);
  } else {
    lines.push(`I don't have messages from the last ${plan.windowDays} days yet, so this is the standard layout.`);
  }
  lines.push("Nothing used gets deleted. Who can see each channel stays the same. One tap undoes it.", "");
  if (!planIsEmpty(plan.garden)) {
    const body = renderGarden(plan.garden, members, channelNames).split("\n").slice(3);
    lines.push(...body.filter((l) => !l.startsWith("↪ moves")));
  } else if (optimizeIsEmpty(plan)) {
    lines.push("Nothing to change with what's picked. Pick more below.");
  }
  if (plan.grown.length) lines.push(`**New, because these areas are busy**: ${plan.grown.map((g) => `#${g.name}`).join(", ")}`);
  if (plan.topics.length) lines.push(`**Topics added** to ${plan.topics.length} channel${plan.topics.length === 1 ? "" : "s"} that had none`);
  if (plan.guide) lines.push(`**#${GUIDE_CHANNEL}**: a pinned map of every section, kept up to date`);
  if (extra) lines.push("", extra);
  lines.push("", `↪ moves · ♻️ back from the archive · ➕ new · 🔐 private and never sent to the AI${plan.garden.reorder === false ? "" : " · busiest areas go on top"}`);
  const text = lines.join("\n").replace(/\n{3,}/g, "\n\n");
  return text.length <= 1990 ? text : `${text.slice(0, 1970)}\n…`;
}

export interface GuideSection {
  name: string;
  blurb: string | null;
  channels: { id: string; topic: string | null }[];
  archive?: boolean;
}

/** The pinned server map in #server-guide. */
export function renderGuide(sections: GuideSection[]): string {
  const lines = ["📘 **Server guide**", "Where everything lives. Drop anything in an inbox and I'll file it in the right place.", ""];
  for (const s of sections) {
    if (s.archive) {
      lines.push(`**${ARCHIVE}**: quiet channels, still there and still searchable.`);
      continue;
    }
    if (!s.channels.length) continue;
    lines.push(`**${s.name}**${s.blurb ? `: ${s.blurb}` : ""}`);
    for (const c of s.channels) {
      const topic = c.topic?.trim() ? ` ${c.topic.trim().split(/(?<=\.)\s/)[0]!.slice(0, 80)}` : "";
      lines.push(`<#${c.id}>${topic}`);
    }
    lines.push("");
  }
  lines.push("Every Sunday I move channels you use up and quiet ones to the archive (`/server tidy`). `/server transfer` merges one channel into another. `/server optimize` redesigns around what you use, and `/server undo` goes back.");
  const text = lines.join("\n");
  return text.length <= 1990 ? text : `${text.slice(0, 1970)}\n…`;
}

/** A short pinned intro for a channel the optimizer adds. */
export function channelIntro(name: string, collection: string | null, topic: string): string {
  const c = collection ? collectionOf(collection) : null;
  return [
    `${c?.emoji ?? "📌"} **Welcome to #${name}**`,
    topic,
    "Post here like a notes app: text, links, photos, voice notes. I'll keep it organized and searchable.",
  ].join("\n");
}

/** The blurb for a category in the guide. */
export function sectionBlurb(categoryName: string): string | null {
  const n = categoryName.toLowerCase().replace(/[^a-z0-9]/g, "");
  return AREAS.find((a) => a.category.toLowerCase().replace(/[^a-z0-9]/g, "") === n)?.blurb ?? null;
}

