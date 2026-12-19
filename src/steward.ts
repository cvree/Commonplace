// The steward: keeps the server in the same shape week after week.
// - Channels you use rise to the top of their own category; quiet ones sink, then go to the archive.
// - An archived channel you start using again goes back to the category it came from.
// - A new channel that repeats one you already have gets a gentle "use #that instead?" before it grows.
// - The archive gets weeded: empty, duplicate and nearly-empty archived channels are offered for merging or deleting.
// It never moves a channel to a different live category (your categories stay yours) and never deletes without a tap.
// Everything in this file is pure so it's easy to test; tidy.ts does the Discord side.
import { collectionForChannel, collection as collectionOf } from "./collections.js";

const DAY = 86_400_000;

// ───────────────────────── similar channels ─────────────────────────

/** Words that don't say what a channel is about. */
const FILLER = new Set(["my", "the", "a", "an", "and", "of", "for", "log", "logs", "track", "tracker", "tracking", "notes", "note", "chat", "channel", "stuff", "things", "info", "list", "lists", "daily", "new", "old", "misc", "general", "2", "3"]);

/** Words that mean the same thing in a channel name. */
const SAME: Record<string, string> = {
  food: "meal", meals: "meal", meal: "meal", eat: "meal", eating: "meal", diet: "meal", recipes: "recipe", recipe: "recipe",
  workout: "fitness", workouts: "fitness", gym: "fitness", exercise: "fitness", fitness: "fitness", lift: "fitness", lifting: "fitness", training: "fitness",
  skincare: "skin", skin: "skin", acne: "skin", eczema: "skin",
  finance: "money", finances: "money", budget: "money", money: "money", spending: "money",
  todo: "task", todos: "task", task: "task", tasks: "task", errands: "task",
  idea: "idea", ideas: "idea", brainstorm: "idea",
  book: "reading", books: "reading", reading: "reading", read: "reading",
  diary: "journal", journal: "journal", journaling: "journal",
  quote: "quote", quotes: "quote", advice: "quote",
  vocab: "word", vocabulary: "word", words: "word", word: "word",
  weight: "weight", weigh: "weight", weighin: "weight", weighins: "weight",
  sleep: "sleep", sleeping: "sleep",
  gift: "gift", gifts: "gift", presents: "gift",
  movie: "watch", movies: "watch", film: "watch", films: "watch", shows: "watch", tv: "watch",
  video: "video", videos: "video", yt: "video", youtube: "video",
};

/** The words that say what a channel is about, with plurals and synonyms folded together. */
export function nameWords(name: string): string[] {
  const raw = name
    .normalize("NFKC")
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean);
  const out = new Set<string>();
  for (const w of raw) {
    if (FILLER.has(w)) continue;
    const stem = SAME[w] ?? (w.length > 3 && w.endsWith("s") && !w.endsWith("ss") ? w.slice(0, -1) : w);
    out.add(SAME[stem] ?? stem);
  }
  return [...out];
}

const letters = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");

export interface Candidate {
  id: string;
  name: string;
  archived: boolean;
  /** Messages it holds (Dodo's saved count). Busier channels make better homes. */
  messages: number;
}

export interface Match {
  id: string;
  name: string;
  archived: boolean;
  score: number;
  /** One plain reason, e.g. "same name", "you already log ⚖️ Weight there". */
  why: string;
}

/** Check-ins that already log somewhere: a new #weight is a duplicate if weight already logs in #skin-track. */
export interface TrackerHome {
  words: string[];
  label: string;
  channelId: string;
}

/** How alike two channel names are, 0 to 1, and why. */
export function likeness(a: string, b: string): { score: number; why: string } {
  if (letters(a) && letters(a) === letters(b)) return { score: 1, why: "same name" };
  const wa = nameWords(a);
  const wb = nameWords(b);
  if (wa.length && wb.length) {
    const shared = wa.filter((w) => wb.includes(w));
    const union = new Set([...wa, ...wb]).size;
    if (shared.length && shared.length === Math.min(wa.length, wb.length)) {
      // Every word of the shorter name is in the longer one: "skin" and "skin-track", "food" and "meals".
      return { score: shared.length / union >= 0.99 ? 0.9 : 0.75, why: shared.length / union >= 0.99 ? "means the same thing" : `both about ${shared.join(" ")}` };
    }
    if (shared.length / union >= 0.5) return { score: 0.7, why: `both about ${shared.join(" ")}` };
    const ca = collectionForChannel(a);
    if (shared.length && ca && ca === collectionForChannel(b)) return { score: 0.6, why: `both ${collectionOf(ca)?.label.toLowerCase() ?? ca}` };
  }
  return { score: 0, why: "" };
}

/**
 * Channels a new one repeats, best first. Live channels beat archived ones at the same likeness,
 * and a busy channel beats an empty one, because the point is to keep using the home you already have.
 */
export function findDuplicates(name: string, selfId: string, others: Candidate[], trackers: TrackerHome[] = []): Match[] {
  const out: Match[] = [];
  const words = nameWords(name);
  for (const t of trackers) {
    if (t.channelId === selfId) continue;
    if (!t.words.some((w) => words.includes(w))) continue;
    const home = others.find((o) => o.id === t.channelId);
    if (home) out.push({ id: home.id, name: home.name, archived: home.archived, score: 0.95, why: `you already log ${t.label} there` });
  }
  for (const o of others) {
    if (o.id === selfId || out.some((m) => m.id === o.id)) continue;
    const { score, why } = likeness(name, o.name);
    if (score >= 0.6) out.push({ id: o.id, name: o.name, archived: o.archived, score, why });
  }
  const weight = (m: Match) => m.score + (m.archived ? 0 : 0.05) + Math.min(0.04, (others.find((o) => o.id === m.id)?.messages ?? 0) / 2500);
  return out.sort((x, y) => weight(y) - weight(x)).slice(0, 3);
}

// ───────────────────────── the weekly tidy ─────────────────────────

export interface TChannel {
  id: string;
  name: string;
  kind: "text" | "forum" | "voice" | "other";
  parentId: string | null;
  position: number;
  createdAt: number;
  lastActivity: number | null;
}

export interface TCategory {
  id: string;
  name: string;
  position: number;
}

export interface TidyInput {
  channels: TChannel[];
  categories: TCategory[];
  /** The archive category, if there is one. */
  archiveId: string | null;
  now?: number;
  /** Days without a message before a channel goes to the archive. */
  quietDays?: number;
  /** Messages per channel in the last 30 days. */
  recent: Map<string, number>;
  /** Messages per channel, ever. */
  totals: Map<string, number>;
  /** Channels you pinned: they keep their spot and are never archived. */
  pins: Set<string>;
  /** Channels Dodo needs where they are (welcome, inbox, check-in logs people use…): never archived. */
  protect: Set<string>;
  /** Where an archived channel lived before (category id). */
  homes: Map<string, string>;
  /** When each channel was archived. */
  archivedAt: Map<string, number>;
  /** Check-ins that log in a channel, so their words count as that channel's. */
  trackers?: TrackerHome[];
}

export interface TidyPlan {
  archive: { id: string; name: string; from: string; fromName: string; quietDays: number | null }[];
  revive: { id: string; name: string; to: string; toName: string }[];
  /** New order for each category whose order changes (text channels and forums only). */
  reorder: { categoryId: string; categoryName: string; order: string[]; risers: string[] }[];
  /** Archived channels worth clearing out. Nothing here happens without a tap. */
  prune: Prune[];
  /** Channels in the archive after this plan, and Discord's cap per category. */
  archiveSize: number;
}

export interface Prune {
  id: string;
  name: string;
  action: "delete" | "merge";
  into?: { id: string; name: string };
  messages: number;
  why: string;
}

/** Discord's limit on channels in one category. */
export const CATEGORY_CAP = 50;
/** Messages in 30 days that count as "in active use" and as "quiet". */
export const BUSY = 8;

/** Busy channels first, then the rest, then the quiet ones. Order inside each group never changes. */
function tier(n: number): number {
  return n >= BUSY ? 0 : n > 0 ? 1 : 2;
}

export function planTidy(input: TidyInput): TidyPlan {
  const now = input.now ?? Date.now();
  const quietMs = (input.quietDays ?? 60) * DAY;
  const catName = new Map(input.categories.map((c) => [c.id, c.name]));
  const isText = (c: TChannel) => c.kind === "text" || c.kind === "forum";
  const plan: TidyPlan = { archive: [], revive: [], reorder: [], prune: [], archiveSize: 0 };
  const inArchive = (c: TChannel) => !!input.archiveId && c.parentId === input.archiveId;
  let archiveSize = input.channels.filter(inArchive).length;

  // 1. Archived channels in use again go home.
  for (const ch of input.channels.filter((c) => isText(c) && inArchive(c))) {
    const lately = ch.lastActivity !== null && now - ch.lastActivity < 7 * DAY && (input.recent.get(ch.id) ?? 0) >= 2;
    if (!lately) continue;
    let home = input.homes.get(ch.id);
    if (!home || !catName.has(home) || home === input.archiveId) {
      // Don't know where it lived: next to the live channel most like it.
      const best = input.channels
        .filter((o) => o.id !== ch.id && isText(o) && o.parentId && !inArchive(o))
        .map((o) => ({ o, s: likeness(ch.name, o.name).score }))
        .sort((a, b) => b.s - a.s)[0];
      home = best && best.s >= 0.6 ? best.o.parentId! : undefined;
    }
    if (!home) continue;
    plan.revive.push({ id: ch.id, name: ch.name, to: home, toName: catName.get(home) ?? "" });
    archiveSize--;
  }

  // 2. Quiet channels go to the archive, as long as their category keeps at least one channel.
  const leaving = new Set<string>();
  for (const cat of input.categories) {
    if (cat.id === input.archiveId) continue;
    const kids = input.channels.filter((c) => c.parentId === cat.id && isText(c));
    let staying = kids.length + plan.revive.filter((r) => r.to === cat.id).length;
    const quiet = kids
      .filter((c) => !input.pins.has(c.id) && !input.protect.has(c.id))
      .filter((c) => now - c.createdAt > 14 * DAY)
      .filter((c) => c.lastActivity === null || now - c.lastActivity > quietMs)
      .sort((a, b) => (a.lastActivity ?? 0) - (b.lastActivity ?? 0));
    for (const c of quiet) {
      if (staying <= 1 || archiveSize >= CATEGORY_CAP) break;
      staying--;
      archiveSize++;
      leaving.add(c.id);
      plan.archive.push({ id: c.id, name: c.name, from: cat.id, fromName: cat.name, quietDays: c.lastActivity === null ? null : Math.floor((now - c.lastActivity) / DAY) });
    }
  }

  // 3. Inside each category: channels in active use rise, quiet ones sink. Pins keep their exact spot.
  for (const cat of input.categories) {
    if (cat.id === input.archiveId) continue;
    const kids = [
      ...input.channels.filter((c) => c.parentId === cat.id && isText(c) && !leaving.has(c.id)),
      ...plan.revive.filter((r) => r.to === cat.id).map((r) => input.channels.find((c) => c.id === r.id)!),
    ];
    const before = kids
      .filter((c) => c.parentId === cat.id)
      .sort((a, b) => a.position - b.position)
      .concat(kids.filter((c) => c.parentId !== cat.id));
    if (before.length < 2) continue;
    const fixed = new Map<number, TChannel>();
    before.forEach((c, i) => {
      if (input.pins.has(c.id) || input.protect.has(c.id)) fixed.set(i, c);
    });
    const loose = before.filter((c) => ![...fixed.values()].includes(c));
    const sorted = loose
      .map((c, i) => ({ c, i, t: tier(input.recent.get(c.id) ?? 0) }))
      .sort((a, b) => a.t - b.t || a.i - b.i)
      .map((x) => x.c);
    const after: TChannel[] = [];
    for (let i = 0, k = 0; i < before.length; i++) after.push(fixed.get(i) ?? sorted[k++]!);
    const changed = after.some((c, i) => c.id !== before[i]!.id);
    if (!changed) continue;
    const risers = after.filter((c, i) => before.indexOf(c) > i && tier(input.recent.get(c.id) ?? 0) === 0).map((c) => c.id);
    plan.reorder.push({ categoryId: cat.id, categoryName: cat.name, order: after.map((c) => c.id), risers });
  }

  // 4. Weed the archive.
  plan.archiveSize = archiveSize;
  if (input.archiveId) {
    const live = input.channels.filter((c) => isText(c) && c.parentId && !inArchive(c) && !leaving.has(c.id));
    const revived = new Set(plan.revive.map((r) => r.id));
    const candidates: Candidate[] = live.map((c) => ({ id: c.id, name: c.name, archived: false, messages: input.totals.get(c.id) ?? 0 }));
    for (const ch of input.channels.filter((c) => isText(c) && inArchive(c) && !revived.has(c.id) && !input.pins.has(c.id))) {
      const total = input.totals.get(ch.id) ?? 0;
      const since = input.archivedAt.get(ch.id) ?? (ch.lastActivity ?? ch.createdAt);
      const quietDays = Math.floor((now - (ch.lastActivity ?? ch.createdAt)) / DAY);
      const twin = findDuplicates(ch.name, ch.id, candidates, input.trackers)[0];
      if (total === 0 && ch.lastActivity === null && now - since > 14 * DAY) {
        plan.prune.push({ id: ch.id, name: ch.name, action: "delete", messages: 0, why: "never used" });
      } else if (twin && twin.score >= 0.7) {
        plan.prune.push({ id: ch.id, name: ch.name, action: "merge", into: { id: twin.id, name: twin.name }, messages: total, why: `${twin.why} as #${twin.name}` });
      } else if (total <= 5 && quietDays > 120) {
        plan.prune.push({ id: ch.id, name: ch.name, action: "delete", messages: total, why: `${total} message${total === 1 ? "" : "s"}, quiet ${quietDays} days` });
      }
    }
  }
  return plan;
}

export function tidyIsEmpty(p: TidyPlan): boolean {
  return !p.archive.length && !p.revive.length && !p.reorder.length;
}

const chan = (id: string) => `<#${id}>`;

/** What a tidy did (or would do), in a few short lines. */
export function renderTidy(p: TidyPlan, done: boolean): string {
  const lines: string[] = [];
  if (tidyIsEmpty(p)) lines.push("🧹 **Everything's where it should be.** Nothing to move this week.");
  else lines.push(done ? "🧹 **Weekly tidy done.** Your categories didn't change, only what's in use moved." : "🧹 **Here's this week's tidy.** Your categories stay exactly as they are.");
  const risers = p.reorder.flatMap((r) => r.risers);
  if (risers.length) lines.push(`⬆️ **Moved up** (in use lately): ${risers.map(chan).join(" ")}`);
  if (p.revive.length) lines.push(`♻️ **Back from the archive**: ${p.revive.map((r) => `${chan(r.id)} → ${r.toName}`).join(", ")}`);
  if (p.archive.length) lines.push(`🗄️ **Archived** (quiet): ${p.archive.map((a) => `${chan(a.id)} ${a.quietDays === null ? "(never used)" : `(${a.quietDays}d)`}`).join(", ")}`);
  const quietOnly = p.reorder.filter((r) => !r.risers.length).length;
  if (quietOnly) lines.push(`⬇️ Quiet channels sank to the bottom of ${quietOnly} categor${quietOnly === 1 ? "y" : "ies"}.`);
  if (p.prune.length) lines.push(`🪴 **The archive could lose ${p.prune.length}**: tap below to review.`);
  if (p.archiveSize >= CATEGORY_CAP - 5) lines.push(`⚠️ The archive holds ${p.archiveSize} of Discord's ${CATEGORY_CAP}-per-category limit.`);
  const text = lines.join("\n");
  return text.length <= 1990 ? text : `${text.slice(0, 1970)}\n…`;
}

export function renderPrune(list: Prune[]): string {
  if (!list.length) return "🪴 **The archive is clean.** Nothing dead in there.";
  const lines = ["🪴 **Archive weeding.** Merging moves every message into the other channel first. Dodo's saved copy stays searchable either way.", ""];
  for (const [n, x] of list.slice(0, 10).entries()) {
    lines.push(`${n + 1}. ${chan(x.id)}: ${x.action === "merge" ? `merge into ${chan(x.into!.id)} (${x.why})` : `delete (${x.why})`}`);
  }
  if (list.length > 10) lines.push(`…and ${list.length - 10} more next week.`);
  return lines.join("\n");
}

// ───────────────────────── dated log lines ─────────────────────────

/**
 * A log line that starts with its own date, the way people keep a running log: "12.18 weight 178.6 10:20am",
 * "12/3 weight 180". Returns the day (YYYY-MM-DD) and the rest of the line, or null if it has no date up front.
 * A date ahead of today belongs to last year.
 */
export function datedLine(text: string, today: string): { day: string; rest: string } | null {
  const m = text.trim().match(/^(\d{1,2})[./-](\d{1,2})(?:[./-](\d{2,4}))?(?=\s)\s+(.*)$/s);
  if (!m) return null;
  const month = Number(m[1]);
  const date = Number(m[2]);
  if (month < 1 || month > 12 || date < 1 || date > 31) return null;
  const [ty] = today.split("-").map(Number) as [number];
  let year = m[3] ? Number(m[3].length === 2 ? `20${m[3]}` : m[3]) : ty;
  let day = `${year}-${String(month).padStart(2, "0")}-${String(date).padStart(2, "0")}`;
  if (!m[3] && day > today) {
    year--;
    day = `${year}-${String(month).padStart(2, "0")}-${String(date).padStart(2, "0")}`;
  }
  return { day, rest: m[4]!.trim() };
}

/** Whether a line names a check-in ("weight 178.6") rather than only having a number in it ("3 spoon fulls"). */
export function namesTracker(text: string, words: string[]): boolean {
  const lower = text.toLowerCase();
  return words.some((w) => new RegExp(`(^|[^a-z])${w.toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}([^a-z]|$)`).test(lower));
}
