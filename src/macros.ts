// /macro: a day's food from your own posts, with calories, protein, sugar and the rest.
// You log food as plain posts ("12.19 food 10am 2 slices bacon, 1 delmonico 0.75lb steak, 950cal 80g protein"),
// sometimes with a photo of the package and no numbers. One AI call reads a day's posts and photos into items with
// estimates; the numbers you wrote always win. Results are kept, so asking again costs nothing.

import { createHash } from "node:crypto";
import type { DatabaseSync } from "node:sqlite";
import type { Brain, Part } from "./brain/brain.js";
import { parseJson } from "./brain/brain.js";
import type { StoredMessage } from "./db.js";
import { datedLine } from "./steward.js";
import { localClock } from "./time.js";

// ───────────────────────── which day ─────────────────────────

/**
 * The day `/macro` was asked about, as YYYY-MM-DD, or null if it isn't a date.
 * "12.19", "12/19", "12-19": this year's Dec 19, unless that's still ahead, then last year's. So on 2027-12-20,
 * "12.19" is 2027-12-19 (never the 2026 one); on 2027-01-05 it's 2026-12-19.
 * "12.19.26", "12/19/2026", "2026-12-19": that exact day. "", "today", "yesterday" work too.
 */
export function resolveMacroDay(input: string | null | undefined, today: string): string | null {
  const s = (input ?? "").trim().toLowerCase();
  if (!s || s === "today") return today;
  if (s === "yesterday") return addDays(today, -1);
  const iso = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
  if (iso) return realDay(Number(iso[1]), Number(iso[2]), Number(iso[3]));
  const m = s.match(/^(\d{1,2})[./-](\d{1,2})(?:[./-](\d{2}|\d{4}))?$/);
  if (!m) return null;
  const month = Number(m[1]);
  const date = Number(m[2]);
  if (m[3]) return realDay(Number(m[3].length === 2 ? `20${m[3]}` : m[3]), month, date);
  const year = Number(today.slice(0, 4));
  const thisYear = realDay(year, month, date);
  if (thisYear && thisYear <= today) return thisYear;
  // Feb 29 asked in a year without one, or a day still ahead: the most recent one before today.
  return realDay(year - 1, month, date) ?? (month === 2 && date === 29 ? lastLeapDay(year) : null);
}

function realDay(y: number, mo: number, d: number): string | null {
  if (mo < 1 || mo > 12 || d < 1 || d > 31) return null;
  const dt = new Date(Date.UTC(y, mo - 1, d));
  if (dt.getUTCMonth() !== mo - 1) return null;
  return dt.toISOString().slice(0, 10);
}

function lastLeapDay(year: number): string | null {
  for (let y = year - 1; y > year - 9; y--) {
    const d = realDay(y, 2, 29);
    if (d) return d;
  }
  return null;
}

export function addDays(day: string, n: number): string {
  const d = new Date(`${day}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

export function dayTitle(day: string): string {
  return new Date(`${day}T12:00:00Z`).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });
}

// ───────────────────────── which posts ─────────────────────────

const FOOD_WORDS =
  /\b(food|ate|eat|eating|breakfast|brunch|lunch|dinner|supper|snacks?|meals?|cal|cals|calories|kcal|protein|carbs?|macros?|servings?|scoops?|slices?|pieces?|bowls?|cups?|tbsp|tsp|oz|lbs?|eggs?|steak|chicken|beef|pork|bacon|turkey|fish|salmon|tuna|shrimp|rice|bread|toast|pasta|oats?|oatmeal|yogurt|cheese|milk|shake|smoothie|fruit|banana|apple|berries|salad|veggies|potato(es)?|fries|burger|pizza|tacos?|burrito|sandwich|wings|sauce|coffee|soda|candy|chips|cookie|cake|ice cream)\b/i;
const OTHER_LOG = /^(weight|sleep|slept|skin|mood|steps|workout|gym|lift|run|journal|note|notes|screen ?time|meds?|water)\b/i;
const UNDATED_FOOD_START = /^(food|ate|breakfast|brunch|lunch|dinner|snack|meal)\b/i;

/** Whether a post (date already taken off) is about food: it names food, amounts or macros, and isn't another log. */
export function looksLikeFood(rest: string, hasPhoto: boolean): boolean {
  const lines = rest.split("\n").map((l) => l.trim()).filter(Boolean);
  if (lines.length > 0 && lines.every((l) => OTHER_LOG.test(l) && !/\bfood\b/i.test(l))) return false;
  if (FOOD_WORDS.test(rest)) return true;
  return hasPhoto && /\d/.test(rest);
}

export interface FoodPost {
  id: string;
  channelId: string;
  /** When it was posted, ms. */
  at: number;
  text: string;
  photos: number;
}

/**
 * Your food posts for one day. A post that starts with a date ("12.19 food …", or just "12.19" then the list)
 * counts for that date, reading the date against the day it was posted, so a 12.19 post from last year never
 * shows up this year. An undated post counts for the day it was posted if it starts like "food …" or "lunch …".
 */
export function foodPostsFor(messages: StoredMessage[], day: string, timeZone: string, photoCount: (m: StoredMessage) => number): FoodPost[] {
  const out: FoodPost[] = [];
  for (const m of messages) {
    const posted = localClock(timeZone, new Date(m.created_at)).date;
    const photos = photoCount(m);
    const dated = datedLine(m.content, posted);
    let text: string | null = null;
    if (dated) {
      if (dated.day === day && looksLikeFood(dated.rest, photos > 0)) text = dated.rest;
    } else if (posted === day && UNDATED_FOOD_START.test(m.content.trim()) && looksLikeFood(m.content, photos > 0)) {
      text = m.content.trim();
    }
    if (text !== null) out.push({ id: m.id, channelId: m.channel_id, at: m.created_at, text, photos });
  }
  return out.sort((a, b) => a.at - b.at);
}

/** Changes whenever a post is added, edited or removed, so a kept answer is only reused while the posts match. */
export function postsSig(posts: FoodPost[]): string {
  const h = createHash("sha1");
  for (const p of posts) h.update(`${p.id}\u0000${p.text}\u0000${p.photos}\u0001`);
  return h.digest("hex").slice(0, 16);
}

// ───────────────────────── reading the food ─────────────────────────

export const NUTRIENTS = ["calories", "protein_g", "carbs_g", "sugar_g", "added_sugar_g", "fat_g", "sat_fat_g", "fiber_g", "sodium_mg"] as const;
export type Nutrient = (typeof NUTRIENTS)[number];
export type Nutrition = Record<Nutrient, number>;
export type Basis = "label" | "logged" | "estimate";

export interface FoodItem extends Nutrition {
  name: string;
  amount: string;
  basis: Basis;
}

export interface Meal {
  postId: string;
  /** "10 AM", or "" if no time. */
  time: string;
  /** Minutes after midnight, for the eating window; null if unknown. */
  minute: number | null;
  items: FoodItem[];
  /** Totals you wrote yourself ("950cal 80g protein"); only the ones you wrote. */
  stated: Partial<Nutrition>;
}

export interface MacroDay {
  day: string;
  meals: Meal[];
  note: string;
}

const NUM = { type: "number" } as const;
const NUTRITION_PROPS = Object.fromEntries(NUTRIENTS.map((n) => [n, NUM]));

export const MACRO_SCHEMA = {
  type: "object",
  properties: {
    meals: {
      type: "array",
      description: "One entry per post, in the same order, using its post number",
      items: {
        type: "object",
        properties: {
          post: { type: "integer" },
          time: { type: "string", description: 'The meal time written in the post as "10:00" (24-hour), or "" if none' },
          stated: {
            type: "object",
            description: "Totals the person wrote for this post (e.g. 950cal 80g protein). -1 for any they did not write.",
            properties: NUTRITION_PROPS,
            required: [...NUTRIENTS],
          },
          items: {
            type: "array",
            items: {
              type: "object",
              properties: {
                name: { type: "string", description: "Short food name with brand if known, e.g. 'Kalona whole milk cottage cheese'" },
                amount: { type: "string", description: "How much, as written, e.g. '4 servings', '0.75 lb'" },
                basis: { type: "string", enum: ["label", "logged", "estimate"], description: "label = read from a package photo; logged = the person wrote it; estimate = your best estimate" },
                ...NUTRITION_PROPS,
              },
              required: ["name", "amount", "basis", ...NUTRIENTS],
            },
          },
        },
        required: ["post", "time", "stated", "items"],
      },
    },
    note: { type: "string", description: "One short sentence on anything you had to guess, or empty" },
  },
  required: ["meals", "note"],
};

const SYSTEM = `You turn someone's food log posts into nutrition numbers.
Each post is a meal or a few foods they ate, with amounts (servings, scoops, pieces, lb, oz). Photos show packaging:
read the nutrition label and serving size from them when visible and multiply by the amount eaten ("4 servings",
"5 pieces of this chicken"); otherwise use typical USDA / brand values. Raw meat weights ("0.75lb steak") are raw weight.
"No sugar" sauces have ~0 sugar. Give every item all nutrients (calories, grams of protein, carbs, sugar, added sugar,
fat, saturated fat, fiber; sodium in mg). If the person wrote totals for a post, copy them into "stated" and still
estimate the items. Ignore anything that isn't food or drink. Be realistic, not conservative.`;

/** Turn the AI's reply into clean meals: drop junk, clamp silly numbers, keep only totals actually written. */
export function normalizeMacros(raw: unknown, posts: FoodPost[], day: string): MacroDay {
  const r = (raw ?? {}) as { meals?: unknown[]; note?: unknown };
  const meals: Meal[] = [];
  for (const m of Array.isArray(r.meals) ? r.meals : []) {
    const x = (m ?? {}) as { post?: unknown; time?: unknown; stated?: Record<string, unknown>; items?: unknown[] };
    const post = posts[Number(x.post) - 1];
    if (!post) continue;
    const items: FoodItem[] = [];
    for (const it of Array.isArray(x.items) ? x.items : []) {
      const y = (it ?? {}) as Record<string, unknown>;
      const name = typeof y.name === "string" ? y.name.trim().slice(0, 60) : "";
      if (!name) continue;
      const basis: Basis = y.basis === "label" || y.basis === "logged" ? y.basis : "estimate";
      items.push({ name, amount: typeof y.amount === "string" ? y.amount.trim().slice(0, 30) : "", basis, ...nutrition(y, false) as Nutrition });
    }
    const stated = nutrition(x.stated ?? {}, true);
    const existing = meals.find((e) => e.postId === post.id);
    if (existing) {
      existing.items.push(...items);
      continue;
    }
    const { time, minute } = mealTime(typeof x.time === "string" ? x.time : "");
    meals.push({ postId: post.id, time, minute, items, stated });
  }
  return { day, meals, note: typeof r.note === "string" ? r.note.trim().slice(0, 200) : "" };
}

const CAPS: Record<Nutrient, number> = { calories: 6000, protein_g: 400, carbs_g: 800, sugar_g: 400, added_sugar_g: 400, fat_g: 400, sat_fat_g: 200, fiber_g: 150, sodium_mg: 15000 };

function nutrition(o: Record<string, unknown>, onlyWritten: boolean): Partial<Nutrition> {
  const out: Partial<Nutrition> = {};
  for (const n of NUTRIENTS) {
    const v = Number(o[n]);
    if (!Number.isFinite(v) || v < 0) {
      if (!onlyWritten) out[n] = 0;
      continue;
    }
    // A 0 in "stated" usually means "not written"; only real numbers you wrote override the estimate.
    if (onlyWritten && v === 0) continue;
    out[n] = Math.min(v, CAPS[n]);
  }
  return out;
}

function mealTime(t: string): { time: string; minute: number | null } {
  const m = t.trim().match(/^(\d{1,2}):(\d{2})$/);
  if (!m) return { time: "", minute: null };
  const h = Number(m[1]);
  const min = Number(m[2]);
  if (h > 23 || min > 59) return { time: "", minute: null };
  const label = `${h % 12 || 12}${min ? `:${String(min).padStart(2, "0")}` : ""} ${h < 12 ? "AM" : "PM"}`;
  return { time: label, minute: h * 60 + min };
}

/** Read a day's food posts (and their photos) in one AI call. */
export async function readFood(brain: Brain, posts: FoodPost[], photos: Map<string, Part[]>, day: string, background = false): Promise<MacroDay> {
  const input: Part[] = [];
  for (const [n, p] of posts.entries()) {
    input.push({ text: `Post ${n + 1} (posted ${new Date(p.at).toISOString()}):\n${p.text}` });
    const pics = photos.get(p.id) ?? [];
    if (pics.length) input.push({ text: `Photos for post ${n + 1}:` }, ...pics);
  }
  input.push({ text: `These are all the food posts for ${day}. Return one meal per post.` });
  const text = await brain.generate({ tier: "fast", system: SYSTEM, input, json: MACRO_SCHEMA, background });
  return normalizeMacros(parseJson(text), posts, day);
}

// ───────────────────────── the numbers ─────────────────────────

export interface MealTotals extends Nutrition {
  /** Which totals came from what you wrote. */
  fromYou: Nutrient[];
}

/** A meal's totals: what you wrote wins; the rest is the sum of its items. */
export function mealTotals(meal: Meal): MealTotals {
  const t = { fromYou: [] as Nutrient[] } as MealTotals;
  for (const n of NUTRIENTS) {
    const items = meal.items.reduce((s, i) => s + i[n], 0);
    const said = meal.stated[n];
    if (said !== undefined) {
      t[n] = said;
      t.fromYou.push(n);
    } else t[n] = items;
  }
  return t;
}

export function dayTotals(d: MacroDay): Nutrition {
  const t = Object.fromEntries(NUTRIENTS.map((n) => [n, 0])) as Nutrition;
  for (const m of d.meals) {
    const mt = mealTotals(m);
    for (const n of NUTRIENTS) t[n] += mt[n];
  }
  return t;
}

export interface Usual {
  days: number;
  avg: Nutrition;
  /** Days with more protein / fewer calories than this one, out of `days`. */
  rankProtein: number;
}

/** Your usual: the average of other days already read, from the last four weeks. Null with fewer than 3. */
export function usualOf(day: string, totals: Nutrition, others: { day: string; totals: Nutrition }[]): Usual | null {
  const pool = others.filter((o) => o.day !== day && o.day < day && o.day >= addDays(day, -28) && o.totals.calories > 0);
  if (pool.length < 3) return null;
  const avg = Object.fromEntries(NUTRIENTS.map((n) => [n, pool.reduce((s, o) => s + o.totals[n], 0) / pool.length])) as Nutrition;
  return { days: pool.length, avg, rankProtein: pool.filter((o) => o.totals.protein_g > totals.protein_g).length };
}

const fmt = (n: number) => Math.round(n).toLocaleString("en-US");
const g = (n: number) => `${fmt(n)} g`;

function diff(now: number, usual: number, unit: string): string {
  const d = Math.round(now - usual);
  if (d === 0) return `same`;
  return `${d > 0 ? "+" : "−"}${fmt(Math.abs(d))}${unit}`;
}

export interface Weight {
  lb: number;
  day: string;
}

/** The /macro reply. Kept under Discord's 2,000 characters. */
export function macroText(d: MacroDay, usual: Usual | null, weight: Weight | null): string {
  const t = dayTotals(d);
  const head = `🍽️ **Food · ${dayTitle(d.day)}**`;
  if (d.meals.length === 0 || t.calories <= 0) return `${head}\nI found posts for this day but couldn't read any food in them.`;

  const lines = [head, `**${fmt(t.calories)} cal · ${g(t.protein_g)} protein · ${g(t.sugar_g)} sugar**`];
  lines.push(`Carbs ${g(t.carbs_g)} · Fat ${g(t.fat_g)} (sat ${g(t.sat_fat_g)}) · Fiber ${g(t.fiber_g)} · Sodium ${fmt(t.sodium_mg)} mg`);

  const kcalP = t.protein_g * 4;
  const kcalC = t.carbs_g * 4;
  const kcalF = t.fat_g * 9;
  const kcalSum = kcalP + kcalC + kcalF;
  const insight: string[] = [`${(t.protein_g / (t.calories / 100)).toFixed(1)} g protein per 100 cal`];
  if (kcalSum > 0) insight.push(`split ${Math.round((kcalP / kcalSum) * 100)}% protein / ${Math.round((kcalC / kcalSum) * 100)}% carbs / ${Math.round((kcalF / kcalSum) * 100)}% fat`);
  lines.push(insight.join(" · "));
  if (weight) lines.push(`${(t.protein_g / weight.lb).toFixed(2)} g protein per lb of bodyweight (${weight.lb} lb on ${weight.day.slice(5).replace("-", ".")})`);
  const timed = d.meals.filter((m) => m.minute !== null).map((m) => m.minute!);
  if (timed.length >= 2) {
    const span = Math.max(...timed) - Math.min(...timed);
    const first = d.meals.find((m) => m.minute === Math.min(...timed))!.time;
    const last = d.meals.find((m) => m.minute === Math.max(...timed))!.time;
    lines.push(`Eating window ${first} to ${last} (${Math.floor(span / 60)}h${span % 60 ? ` ${span % 60}m` : ""}), ${d.meals.length} meals`);
  }

  if (usual) {
    lines.push(
      "",
      `**vs your usual** (${usual.days} days): ${diff(t.calories, usual.avg.calories, " cal")} · protein ${diff(t.protein_g, usual.avg.protein_g, " g")} · sugar ${diff(t.sugar_g, usual.avg.sugar_g, " g")} · fiber ${diff(t.fiber_g, usual.avg.fiber_g, " g")}`,
    );
    if (usual.rankProtein === 0 && usual.days >= 5) lines.push(`🏆 Most protein of your last ${usual.days + 1} logged days.`);
  }

  // Top protein sources.
  const all = d.meals.flatMap((m) => m.items).filter((i) => i.protein_g > 0).sort((a, b) => b.protein_g - a.protein_g);
  if (all.length >= 2) {
    const top = all.slice(0, 3).map((i) => `${i.name} ${g(i.protein_g)}`);
    lines.push(`**Top protein:** ${top.join(", ")}`);
  }

  const flags: string[] = [];
  if (t.sodium_mg > 2300) flags.push(`sodium is over the 2,300 mg daily guideline`);
  if (t.fiber_g < 15) flags.push(`fiber is low (aim for 25 to 38 g; berries, beans or veggies help)`);
  if (t.added_sugar_g > 36) flags.push(`added sugar is over 36 g`);
  if (t.sat_fat_g > 30) flags.push(`saturated fat is high (${g(t.sat_fat_g)})`);
  if (flags.length) lines.push(`**Worth knowing:** ${flags.join("; ")}.`);

  lines.push("");
  for (const m of d.meals) {
    const mt = mealTotals(m);
    const you = mt.fromYou.includes("calories") || mt.fromYou.includes("protein_g") ? " _(your numbers)_" : "";
    lines.push(`**${m.time || "Meal"}** · ${fmt(mt.calories)} cal · ${g(mt.protein_g)} protein${you}`);
    for (const i of m.items) {
      const mark = i.basis === "estimate" ? "~" : "";
      const label = i.basis === "label" ? " 🏷️" : "";
      lines.push(`• ${i.name}${i.amount ? ` (${i.amount})` : ""}: ${mark}${fmt(i.calories)} cal, ${mark}${g(i.protein_g)} P, ${g(i.sugar_g)} sugar${label}`);
    }
  }
  lines.push("", `_~ is an estimate, 🏷️ was read off the package photo. Totals you wrote yourself always win.${d.note ? ` ${d.note}` : ""}_`);

  let text = lines.join("\n");
  while (text.length > 1990 && lines.length > 6) {
    // Drop item lines from the bottom first; the totals up top matter most.
    const idx = lines.map((l, n) => (l.startsWith("• ") ? n : -1)).filter((n) => n >= 0).pop();
    if (idx === undefined) break;
    lines.splice(idx, 1);
    text = lines.join("\n");
  }
  return text.slice(0, 1990);
}

// ───────────────────────── keeping results ─────────────────────────

const SCHEMA = `
CREATE TABLE IF NOT EXISTS macro_days (
  guild_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  day TEXT NOT NULL,
  sig TEXT NOT NULL,
  data TEXT NOT NULL,
  at INTEGER NOT NULL,
  PRIMARY KEY (guild_id, user_id, day)
);`;

export class MacroLog {
  constructor(private db: DatabaseSync) {
    db.exec(SCHEMA);
  }

  get(guildId: string, userId: string, day: string, sig: string): MacroDay | null {
    const r = this.db.prepare("SELECT sig, data FROM macro_days WHERE guild_id = ? AND user_id = ? AND day = ?").get(guildId, userId, day) as { sig: string; data: string } | undefined;
    return r && r.sig === sig ? (JSON.parse(r.data) as MacroDay) : null;
  }

  save(guildId: string, userId: string, d: MacroDay, sig: string, now = Date.now()): void {
    this.db
      .prepare(
        `INSERT INTO macro_days (guild_id, user_id, day, sig, data, at) VALUES (?, ?, ?, ?, ?, ?)
         ON CONFLICT(guild_id, user_id, day) DO UPDATE SET sig = excluded.sig, data = excluded.data, at = excluded.at`,
      )
      .run(guildId, userId, d.day, sig, JSON.stringify(d), now);
  }

  /** Totals of every day read so far in a range. */
  totals(guildId: string, userId: string, fromDay: string, toDay: string): { day: string; totals: Nutrition }[] {
    const rows = this.db
      .prepare("SELECT day, data FROM macro_days WHERE guild_id = ? AND user_id = ? AND day >= ? AND day <= ? ORDER BY day")
      .all(guildId, userId, fromDay, toDay) as { day: string; data: string }[];
    return rows.map((r) => ({ day: r.day, totals: dayTotals(JSON.parse(r.data) as MacroDay) }));
  }

  has(guildId: string, userId: string, day: string): boolean {
    return Boolean(this.db.prepare("SELECT 1 FROM macro_days WHERE guild_id = ? AND user_id = ? AND day = ?").get(guildId, userId, day));
  }

  /** One person's saved posts in a time range, oldest first. */
  messages(guildId: string, userId: string, from: number, to: number): StoredMessage[] {
    return this.db
      .prepare("SELECT * FROM messages WHERE guild_id = ? AND author_id = ? AND created_at >= ? AND created_at < ? ORDER BY created_at")
      .all(guildId, userId, from, to) as unknown as StoredMessage[];
  }

  forget(guildId: string, userId: string): void {
    this.db.prepare("DELETE FROM macro_days WHERE guild_id = ? AND user_id = ?").run(guildId, userId);
  }
}
