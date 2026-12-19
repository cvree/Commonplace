// The rotating main game on page 4. Each type has its own generator AND an independent validator: a logic game
// is brute-forced to prove exactly one solution, comparisons are checked against reference values (no ties unless
// "same" is an offered answer), and food values come from the nutrition table, never from a model.
import { seeded } from "../../puzzles.js";
import type { Freshness } from "../freshness.js";
import type { GameType, MainGame } from "../types.js";
import { FOODS, roundKcal, roundProtein, type Food } from "./nutrition.js";

type Rnd = () => number;
const pick = <T,>(rnd: Rnd, a: readonly T[]): T => a[Math.floor(rnd() * a.length)]!;
const shuffle = <T,>(rnd: Rnd, a: readonly T[]): T[] => {
  const out = [...a];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [out[i], out[j]] = [out[j]!, out[i]!];
  }
  return out;
};

export interface GameResult {
  game: MainGame;
  /** Ledger keys this game consumes (food ids, fact ids…). */
  keys: { kind: "food" | "game"; key: string }[];
  /** Private QA lines. */
  check: string[];
}

// ───────── Guess the Macros ─────────

/** Six foods: at least one staple, one takeout, one gym food, and one surprising pair. Not a set seen in 14 days. */
export function makeMacros(rnd: Rnd, f: Freshness | null): GameResult | null {
  const recentFoods = new Set(f ? f.recent("food", 14).map((r) => r.key) : []);
  const fresh = FOODS.filter((x) => !recentFoods.has(x.id));
  if (fresh.length < 8) return null;
  const by = (g: Food["group"]) => shuffle(rnd, fresh.filter((x) => x.group === g));
  const picked: Food[] = [];
  for (const g of ["staple", "takeout", "gym"] as const) {
    const x = by(g)[0];
    if (x) picked.push(x);
  }
  // A surprising pair: two foods with similar calories but very different protein (or the reverse).
  const rest = shuffle(rnd, fresh.filter((x) => !picked.includes(x)));
  let pair: [Food, Food] | null = null;
  for (let i = 0; i < rest.length && !pair; i++)
    for (let j = i + 1; j < rest.length && !pair; j++) {
      const a = rest[i]!;
      const b = rest[j]!;
      if (Math.abs(a.kcal - b.kcal) <= 25 && Math.abs(a.protein - b.protein) >= 8) pair = [a, b];
    }
  if (pair) picked.push(...pair);
  for (const x of rest) if (picked.length < 6 && !picked.includes(x)) picked.push(x);
  if (picked.length < 6) return null;
  const foods = shuffle(rnd, picked.slice(0, 6));
  const answer = foods.map((x, i) => `${i + 1}) ${roundProtein(x.protein)} g, ${roundKcal(x.kcal)} kcal`).join(" · ");
  return {
    game: {
      type: "macros",
      title: "Guess the macros",
      intro: "Fold the key back first. A protein guess within 2 g scores a point; calories within 20 score another.",
      body: { kind: "macros", foods: foods.map((x) => ({ name: x.name, serving: x.serving })) },
      answer,
      score: "____ / 12",
      sources: [...new Set(foods.map((x) => x.source.replace(/, scaled.*$/, "").replace(/:.*$/, "")))],
      explain: pair ? `${pair[0].name} and ${pair[1].name} land within ${Math.round(Math.abs(pair[0].kcal - pair[1].kcal))} kcal of each other, with very different protein.` : undefined,
    },
    keys: [...foods.map((x) => ({ kind: "food" as const, key: x.id }))],
    check: foods.map((x) => `${x.name} · ${x.serving}: ${x.protein.toFixed(1)} g → ${roundProtein(x.protein)} g; ${x.kcal.toFixed(0)} kcal → ${roundKcal(x.kcal)} (${x.source})`),
  };
}

// ───────── Deduction (who's where) ─────────

type Clue = { text: string; ok: (perm: string[]) => boolean };

const THEMES = [
  { title: "Which locker has the protein bars?", slot: "locker", intro: "Five lockers in a row hold five things. Write what's in each locker, 1 to 5. Use each item once.", items: ["protein bars", "a towel", "headphones", "a jump rope", "flip-flops"] },
  { title: "Who's in line at the taco truck?", slot: "spot", intro: "Five friends wait in a line, 1 at the front. Write each name under their spot.", items: ["Ines", "Marco", "Tavi", "June", "Rafe"] },
  { title: "Where did the plants end up?", slot: "shelf", intro: "Five plants sit on a windowsill, 1 on the left. Write each plant under its spot.", items: ["basil", "a cactus", "a fern", "mint", "a succulent"] },
  { title: "Which tide pool has the octopus?", slot: "pool", intro: "Five tide pools run along the rocks, 1 nearest the parking lot. Write what lives in each.", items: ["an octopus", "a sea star", "an anemone", "a crab", "a sculpin"] },
  { title: "Who parked where?", slot: "space", intro: "Five bikes stand in a rack, 1 on the left. Write each rider under their space.", items: ["Noor", "Wes", "Kiko", "Dario", "Pam"] },
];

function permutations<T>(a: T[]): T[][] {
  if (a.length <= 1) return [a];
  return a.flatMap((x, i) => permutations([...a.slice(0, i), ...a.slice(i + 1)]).map((p) => [x, ...p]));
}

function clueBank(items: string[], sol: string[], slot: string): Clue[] {
  const pos = (p: string[], x: string) => p.indexOf(x);
  const out: Clue[] = [];
  const cap = (s: string) => s[0]!.toUpperCase() + s.slice(1);
  for (const a of items)
    for (const b of items) {
      if (a === b) continue;
      const d = pos(sol, b) - pos(sol, a);
      if (d === 1) out.push({ text: `${cap(a)} is immediately left of ${b}.`, ok: (p) => pos(p, b) - pos(p, a) === 1 });
      if (d > 1) out.push({ text: `${cap(a)} is somewhere left of ${b}, not next to it.`, ok: (p) => pos(p, b) - pos(p, a) > 1 });
      if (d === 2) out.push({ text: `${cap(b)} is two ${slot}s right of ${a}.`, ok: (p) => pos(p, b) - pos(p, a) === 2 });
    }
  for (const a of items) {
    const i = pos(sol, a);
    if (i === 0 || i === items.length - 1) out.push({ text: `${cap(a)} is at one end.`, ok: (p) => pos(p, a) === 0 || pos(p, a) === items.length - 1 });
    if (i > 0 && i < items.length - 1) out.push({ text: `${cap(a)} isn't at either end.`, ok: (p) => pos(p, a) > 0 && pos(p, a) < items.length - 1 });
    if (i === 2) out.push({ text: `${cap(a)} is in the middle.`, ok: (p) => pos(p, a) === 2 });
  }
  return out;
}

/** Exactly-one-solution check by brute force. */
export function countSolutions(items: string[], clues: Clue[]): number {
  return permutations(items).filter((p) => clues.every((c) => c.ok(p))).length;
}

export function makeDeduction(rnd: Rnd): GameResult {
  const theme = pick(rnd, THEMES);
  const items = theme.items;
  for (let attempt = 0; attempt < 50; attempt++) {
    const sol = shuffle(rnd, items);
    const bank = shuffle(rnd, clueBank(items, sol, theme.slot));
    const clues: Clue[] = [];
    for (const c of bank) {
      if (countSolutions(items, clues) === 1) break;
      const before = countSolutions(items, clues);
      if (countSolutions(items, [...clues, c]) < before) clues.push(c);
    }
    if (countSolutions(items, clues) !== 1) continue;
    // Trim: drop any clue that isn't needed, so every clue earns its place.
    for (let i = clues.length - 1; i >= 0; i--) {
      const without = clues.filter((_, k) => k !== i);
      if (countSolutions(items, without) === 1) clues.splice(i, 1);
    }
    if (clues.length < 3 || clues.length > 5) continue;
    return {
      game: {
        type: "deduction",
        title: theme.title,
        intro: theme.intro,
        body: { kind: "deduction", slots: items.length, slotLabel: theme.slot, items: [...items].sort(), clues: clues.map((c) => c.text) },
        answer: sol.map((x, i) => `${i + 1} ${x}`).join(", "),
        explain: `Exactly one order fits all ${clues.length} clues (checked by trying all 120).`,
      },
      keys: [{ kind: "game", key: `deduction:${theme.slot}:${sol.join("|")}` }],
      check: [`unique solution: ${sol.join(" | ")}`, ...clues.map((c) => `clue: ${c.text}`)],
    };
  }
  throw new Error("deduction generator failed");
}

// ───────── Timeline ─────────

/** Dated facts for the timeline game. Years only; each is a widely documented date. */
export const DATED: { id: string; label: string; year: number; area: string }[] = [
  { id: "fleming", label: "Alexander Fleming notices mold killing bacteria: penicillin", year: 1928, area: "science" },
  { id: "insulin", label: "Insulin is first used to treat a person with diabetes", year: 1922, area: "health" },
  { id: "transistor", label: "Bell Labs demonstrates the first transistor", year: 1947, area: "tech" },
  { id: "dna", label: "Watson and Crick publish the DNA double helix", year: 1953, area: "biotech" },
  { id: "bannister", label: "Roger Bannister runs the first sub-four-minute mile", year: 1954, area: "fitness" },
  { id: "disneyland", label: "Disneyland opens in Anaheim", year: 1955, area: "california" },
  { id: "sputnik", label: "Sputnik 1 becomes the first artificial satellite", year: 1957, area: "space" },
  { id: "beatles", label: "The Beatles play The Ed Sullivan Show", year: 1964, area: "music" },
  { id: "superbowl", label: "The first Super Bowl is played", year: 1967, area: "sports" },
  { id: "apollo", label: "Apollo 11 lands on the Moon", year: 1969, area: "space" },
  { id: "starbucks", label: "The first Starbucks opens in Seattle", year: 1971, area: "food" },
  { id: "ironman", label: "The first Ironman triathlon is held in Hawaii", year: 1978, area: "fitness" },
  { id: "channel-islands", label: "Channel Islands National Park is established", year: 1980, area: "california" },
  { id: "mtv", label: "MTV goes on the air", year: 1981, area: "music" },
  { id: "mbari-aquarium", label: "Monterey Bay Aquarium opens", year: 1984, area: "marine" },
  { id: "nes", label: "The Nintendo Entertainment System launches in North America", year: 1985, area: "games" },
  { id: "www", label: "Tim Berners-Lee proposes the World Wide Web", year: 1989, area: "tech" },
  { id: "hubble", label: "The Hubble Space Telescope launches", year: 1990, area: "space" },
  { id: "northridge", label: "The Northridge earthquake shakes Los Angeles", year: 1994, area: "california" },
  { id: "dolly", label: "Dolly the sheep, the first cloned mammal, is born", year: 1996, area: "biotech" },
  { id: "deepblue", label: "IBM's Deep Blue beats chess champion Garry Kasparov", year: 1997, area: "ai" },
  { id: "napster", label: "Napster launches music file sharing", year: 1999, area: "music" },
  { id: "csuci", label: "CSU Channel Islands welcomes its first students", year: 2002, area: "california" },
  { id: "genome", label: "The Human Genome Project is declared complete", year: 2003, area: "biotech" },
  { id: "youtube", label: "The first YouTube video is uploaded", year: 2005, area: "tech" },
  { id: "iphone", label: "The first iPhone goes on sale", year: 2007, area: "tech" },
  { id: "spotify", label: "Spotify launches in Europe", year: 2008, area: "music" },
  { id: "minecraft", label: "Minecraft's full version is released", year: 2011, area: "games" },
  { id: "crispr", label: "Doudna and Charpentier publish CRISPR-Cas9 gene editing", year: 2012, area: "biotech" },
  { id: "alphafold", label: "AlphaFold 2 stuns the protein-structure contest CASP14", year: 2020, area: "ai" },
  { id: "chatgpt", label: "ChatGPT is released to the public", year: 2022, area: "ai" },
  { id: "origin", label: "Darwin publishes On the Origin of Species", year: 1859, area: "science" },
  { id: "periodic", label: "Mendeleev publishes his periodic table", year: 1869, area: "science" },
  { id: "goldrush", label: "Gold is found at Sutter's Mill, starting the California Gold Rush", year: 1848, area: "california" },
  { id: "relativity", label: "Einstein publishes general relativity", year: 1915, area: "science" },
  { id: "pluto", label: "Clyde Tombaugh discovers Pluto", year: 1930, area: "space" },
  { id: "goldengate", label: "The Golden Gate Bridge opens", year: 1937, area: "california" },
];

export function makeTimeline(rnd: Rnd, f: Freshness | null): GameResult {
  const used = new Set(f ? f.recent("game", 30).filter((r) => r.key.startsWith("fact:")).map((r) => r.key.slice(5)) : []);
  const pool = shuffle(rnd, DATED.filter((d) => !used.has(d.id)).length >= 10 ? DATED.filter((d) => !used.has(d.id)) : DATED);
  const chosen: typeof DATED = [];
  for (const d of pool) {
    if (chosen.length >= 5) break;
    // Distinct years at least 3 apart, and no more than two from one area.
    if (chosen.some((c) => Math.abs(c.year - d.year) < 3)) continue;
    if (chosen.filter((c) => c.area === d.area).length >= 2) continue;
    chosen.push(d);
  }
  const letters = ["A", "B", "C", "D", "E"];
  const shown = shuffle(rnd, chosen).map((d, i) => ({ ...d, letter: letters[i]! }));
  const order = [...shown].sort((a, b) => a.year - b.year);
  return {
    game: {
      type: "timeline",
      title: "Put it in order",
      intro: "Number these 1 to 5, earliest first. A point for each one in the right spot; a bonus point if you can name any year within 5.",
      body: { kind: "timeline", events: shown.map((d) => ({ label: d.label, letter: d.letter })) },
      answer: order.map((d) => `${d.letter} ${d.year}`).join(" · "),
      score: "____ / 5",
    },
    keys: chosen.map((d) => ({ kind: "game" as const, key: `fact:${d.id}` })),
    check: order.map((d) => `${d.year} ${d.label}`),
  };
}

// ───────── Three-clue mystery ─────────

type Phrase = { pos: (v: string) => string; neg: (v: string) => string };
const CASES: { title: string; question: string; names: string[]; dims: Record<string, string[]>; phrase: Record<string, Phrase> }[] = [
  {
    title: "Who ate the last dumpling?",
    question: "Three clues, four roommates. Who ate it?",
    names: ["Lio", "Bea", "Ozzy", "Mina"],
    dims: { drink: ["boba", "coffee", "tea", "boba"], seat: ["couch", "floor", "couch", "stool"], shirt: ["striped", "plain", "plain", "striped"] },
    phrase: {
      drink: { pos: (v) => `was drinking ${v}`, neg: (v) => `wasn't drinking ${v}` },
      seat: { pos: (v) => `was sitting on the ${v}`, neg: (v) => `wasn't sitting on the ${v}` },
      shirt: { pos: (v) => `wore a ${v} shirt`, neg: (v) => `didn't wear a ${v} shirt` },
    },
  },
  {
    title: "Who left the lab fridge open?",
    question: "Three clues, four lab partners. Who left it open?",
    names: ["Ari", "Dev", "Sol", "Tess"],
    dims: { bench: ["window", "door", "window", "door"], gloves: ["blue", "purple", "purple", "blue"], snack: ["chips", "fruit", "fruit", "chips"] },
    phrase: {
      bench: { pos: (v) => `works at the ${v} bench`, neg: (v) => `doesn't work at the ${v} bench` },
      gloves: { pos: (v) => `wears ${v} gloves`, neg: (v) => `doesn't wear ${v} gloves` },
      snack: { pos: (v) => `brought ${v}`, neg: (v) => `didn't bring ${v}` },
    },
  },
  {
    title: "Who borrowed the tent?",
    question: "Three clues, four campers. Who has it?",
    names: ["Remy", "Kai", "Lou", "Nia"],
    dims: { car: ["van", "hatchback", "van", "truck"], dog: ["a dog", "no dog", "no dog", "a dog"], site: ["beach", "canyon", "canyon", "beach"] },
    phrase: {
      car: { pos: (v) => `drives a ${v}`, neg: (v) => `doesn't drive a ${v}` },
      dog: { pos: (v) => (v === "a dog" ? "brought a dog" : "came without a dog"), neg: (v) => (v === "a dog" ? "didn't bring a dog" : "didn't come alone") },
      site: { pos: (v) => `camped at the ${v} site`, neg: (v) => `didn't camp at the ${v} site` },
    },
  },
];

export function makeMystery(rnd: Rnd): GameResult {
  for (let attempt = 0; attempt < 60; attempt++) {
    const c = pick(rnd, CASES);
    const dims = Object.keys(c.dims);
    const culprit = Math.floor(rnd() * c.names.length);
    const values = (d: string) => c.dims[d]!;
    // One clue per dimension, true of the culprit: "The culprit <did X>" or "The culprit <didn't do Y>".
    const clues = dims.map((d) => {
      const v = values(d)[culprit]!;
      const others = [...new Set(values(d).filter((x) => x !== v))];
      const negative = rnd() < 0.4 && others.length > 0;
      const val = negative ? pick(rnd, others) : v;
      const text = `The culprit ${negative ? c.phrase[d]!.neg(val) : c.phrase[d]!.pos(val)}.`;
      return { text, ok: (i: number) => (negative ? values(d)[i] !== val : values(d)[i] === val) };
    });
    const fits = c.names.map((_, i) => clues.every((cl) => cl.ok(i)));
    if (fits.filter(Boolean).length !== 1) continue;
    // Every clue must eliminate someone (no freebies).
    if (clues.some((cl) => c.names.every((_, i) => cl.ok(i)))) continue;
    const suspects = c.names.map((n, i) => ({ name: n, note: dims.map((d) => c.phrase[d]!.pos(values(d)[i]!)).join(", ") }));
    return {
      game: {
        type: "mystery",
        title: c.title,
        intro: "Read the suspects, then the clues. Exactly one person fits all three.",
        body: { kind: "mystery", suspects, clues: clues.map((cl) => cl.text), question: c.question },
        answer: c.names[culprit]!,
        explain: "Each clue rules out at least one roommate; only one fits all three.",
      },
      keys: [{ kind: "game", key: `mystery:${c.title}:${culprit}` }],
      check: [`unique culprit ${c.names[culprit]}`, ...clues.map((cl) => cl.text)],
    };
  }
  throw new Error("mystery generator failed");
}

// ───────── Higher / lower ─────────

/** Reference pairs with documented values. `same` pairs are only used when "Same" is an offered answer. */
export const COMPARISONS: { id: string; a: string; av: number; b: string; bv: number; unit: string; ask: string; note: string }[] = [
  { id: "whitney-rainier", a: "Mount Whitney", av: 14505, b: "Mount Rainier", bv: 14410, unit: "ft", ask: "Taller?", note: "Whitney 14,505 ft; Rainier 14,410 ft (USGS)" },
  { id: "trench-everest", a: "Depth of the Mariana Trench", av: 35876, b: "Height of Mount Everest", bv: 29032, unit: "ft", ask: "Bigger number?", note: "Challenger Deep ≈ 35,876 ft (NOAA); Everest 29,032 ft" },
  { id: "venus-day-year", a: "One day on Venus (one spin)", av: 243, b: "One year on Venus", bv: 225, unit: "Earth days", ask: "Longer?", note: "Rotation ≈ 243 days, orbit ≈ 225 days (NASA)" },
  { id: "tahoe-crater", a: "Lake Tahoe's deepest point", av: 1645, b: "Crater Lake's deepest point", bv: 1949, unit: "ft", ask: "Deeper?", note: "Tahoe 1,645 ft; Crater Lake 1,949 ft (USGS/NPS)" },
  { id: "santacruz-santarosa", a: "Santa Cruz Island", av: 96, b: "Santa Rosa Island", bv: 84, unit: "sq mi", ask: "Bigger?", note: "Santa Cruz ≈ 96 sq mi; Santa Rosa ≈ 84 sq mi (NPS)" },
  { id: "coffee-cola", a: "Caffeine in 8 fl oz brewed coffee", av: 95, b: "Caffeine in a 12 fl oz Coca-Cola", bv: 34, unit: "mg", ask: "More caffeine?", note: "Coffee ≈ 95 mg (USDA); Coke 34 mg (Coca-Cola)" },
  { id: "teeth-dog", a: "Teeth in an adult human", av: 32, b: "Teeth in an adult dog", bv: 42, unit: "teeth", ask: "More?", note: "Humans 32; dogs 42 (AVMA)" },
  { id: "moon-earth", a: "Distance to the Moon", av: 238900, b: "Earth's circumference at the equator", bv: 24901, unit: "mi", ask: "Longer?", note: "Moon ≈ 238,900 mi away; equator 24,901 mi (NASA)" },
  { id: "eiffel-gg", a: "Eiffel Tower", av: 1083, b: "A Golden Gate Bridge tower", bv: 746, unit: "ft", ask: "Taller?", note: "Eiffel ≈ 1,083 ft with antennas; GGB towers 746 ft" },
  { id: "alaska-texas", a: "Alaska", av: 665384, b: "Texas", bv: 268596, unit: "sq mi", ask: "Bigger?", note: "Census Bureau total area" },
  { id: "piano-constellations", a: "Keys on a standard piano", av: 88, b: "Official constellations (IAU)", bv: 88, unit: "", ask: "More, or the same?", note: "Both 88" },
  { id: "hummingbird-heart", a: "A hummingbird's top heart rate", av: 1200, b: "A sprinting human's top heart rate", bv: 200, unit: "beats/min", ask: "Faster?", note: "Hummingbird ≈ 1,200 bpm; human ≈ 200 bpm" },
];

export function makeHigherLower(rnd: Rnd, f: Freshness | null): GameResult {
  const used = new Set(f ? f.recent("game", 30).filter((r) => r.key.startsWith("cmp:")).map((r) => r.key.slice(4)) : []);
  const pool = shuffle(rnd, COMPARISONS.filter((c) => !used.has(c.id)).length >= 4 ? COMPARISONS.filter((c) => !used.has(c.id)) : COMPARISONS);
  const chosen = pool.slice(0, 4);
  const allowSame = chosen.some((c) => c.av === c.bv);
  for (const c of chosen) if (c.av === c.bv && !c.ask.includes("same")) throw new Error(`tie without a "same" option: ${c.id}`);
  const pairs = chosen.map((c) => (rnd() < 0.5 ? { a: c.a, b: c.b, ask: c.ask, ans: c.av > c.bv ? "A" : c.av < c.bv ? "B" : "Same" } : { a: c.b, b: c.a, ask: c.ask, ans: c.bv > c.av ? "A" : c.bv < c.av ? "B" : "Same" }));
  return {
    game: {
      type: "higherlower",
      title: "Higher or lower?",
      intro: `Circle A or B for each pair${allowSame ? ", or Same if they're equal" : ""}. Then guess how far apart they are for a bonus.`,
      body: { kind: "higherlower", pairs: pairs.map((p) => ({ a: p.a, b: p.b, ask: p.ask })) },
      answer: pairs.map((p, i) => `${i + 1} ${p.ans}: ${chosen[i]!.note}.`).join(" "),
      score: "____ / 4",
    },
    keys: chosen.map((c) => ({ kind: "game" as const, key: `cmp:${c.id}` })),
    check: chosen.map((c) => `${c.a} ${c.av} ${c.unit} vs ${c.b} ${c.bv} ${c.unit}`),
  };
}

// ───────── Wild card ─────────

const TRUE_ODD = [
  "An octopus has three hearts.",
  "A day on Venus lasts longer than a year on Venus.",
  "Bananas are very slightly radioactive.",
  "Sharks were around before the first trees.",
  "Wombat droppings come out roughly cube-shaped.",
  "Sunlight takes about eight minutes to reach Earth.",
  "A hummingbird's heart can top 1,000 beats a minute.",
  "Sea otters sometimes hold paws while they sleep.",
];
const IMPOSSIBLE = [
  { claim: "A friend walked the full 26.2-mile marathon route in two hours flat.", why: "That's 13 mph. Even world-class race walkers take close to three hours." },
  { claim: "My phone logged three hours of screen time between 6 pm and 8 pm tonight.", why: "Two hours can't hold three hours of use." },
  { claim: "The band went on at 7:45 pm, played a 90-minute set and was done by 8:30.", why: "7:45 plus 90 minutes is 9:15." },
  { claim: "A barista poured a 16 oz latte into an 8 oz cup without spilling.", why: "The cup holds half of it." },
  { claim: "Born on Feb. 29, 2004, he celebrated on his exact birthday in 2009.", why: "2009 wasn't a leap year; there was no Feb. 29." },
  { claim: "The freezer read 40°F all week and the ice cream stayed rock solid.", why: "40°F is above freezing; ice cream softens and melts." },
];

const REBUS = [
  { lines: ["MIND", "MATTER"], stack: true, answer: "Mind over matter" },
  { lines: ["STAND", "I"], stack: true, answer: "I understand" },
  { lines: ["HEAD", "HEELS"], stack: true, answer: "Head over heels" },
  { lines: ["MAN", "BOARD"], stack: true, answer: "Man overboard" },
  { lines: ["ECNALG"], stack: false, answer: "A backward glance" },
  { lines: ["CYCLE CYCLE CYCLE"], stack: false, answer: "Tricycle" },
  { lines: ["DICE DICE"], stack: false, answer: "Paradise (pair o' dice)" },
  { lines: ["WEAR", "LONG"], stack: true, answer: "Long underwear" },
  { lines: ["BAN ANA"], stack: false, answer: "Banana split" },
  { lines: ["GROUND", "FEET FEET FEET FEET FEET FEET"], stack: true, answer: "Six feet underground" },
];

/** Real town coordinates (lat, lon) for the tiny map mystery. */
export const TOWNS: { name: string; lat: number; lon: number }[] = [
  { name: "Ojai", lat: 34.448, lon: -119.243 },
  { name: "Ventura", lat: 34.275, lon: -119.229 },
  { name: "Oxnard", lat: 34.197, lon: -119.177 },
  { name: "Camarillo", lat: 34.216, lon: -119.038 },
  { name: "Thousand Oaks", lat: 34.17, lon: -118.838 },
  { name: "Newbury Park", lat: 34.184, lon: -118.911 },
  { name: "Simi Valley", lat: 34.269, lon: -118.781 },
  { name: "Santa Paula", lat: 34.354, lon: -119.059 },
  { name: "Fillmore", lat: 34.399, lon: -118.918 },
  { name: "Port Hueneme", lat: 34.148, lon: -119.195 },
  { name: "Moorpark", lat: 34.286, lon: -118.882 },
];

export function makeWildcard(rnd: Rnd, f: Freshness | null): GameResult {
  const lastVariant = f?.recent("game", 14).find((r) => r.key.startsWith("wild:"))?.key.slice(5);
  const variants = (["impossible", "rebus", "map"] as const).filter((v) => v !== lastVariant);
  const variant = pick(rnd, variants);
  if (variant === "impossible") {
    const bad = pick(rnd, IMPOSSIBLE);
    const lines = shuffle(rnd, [...shuffle(rnd, TRUE_ODD).slice(0, 3), bad.claim]);
    const letter = "ABCD"[lines.indexOf(bad.claim)]!;
    return {
      game: { type: "wildcard", title: "Spot the impossible claim", intro: "Three of these sound wild but are true. One can't be. Which one, and why?", body: { kind: "wildcard", variant, lines, ask: "Impossible: ____   Why: ______________________" }, answer: `${letter}. ${bad.why}`, explain: "The other three are documented facts." },
      keys: [{ kind: "game", key: `wild:${variant}` }, { kind: "game", key: `claim:${bad.claim.slice(0, 30)}` }],
      check: [`impossible: ${bad.claim} (${bad.why})`],
    };
  }
  if (variant === "rebus") {
    const set = shuffle(rnd, REBUS).slice(0, 4);
    return {
      game: { type: "wildcard", title: "Read the picture", intro: "Each box is a phrase hiding in how the words sit. Say it out loud.", body: { kind: "wildcard", variant, lines: set.map((r) => (r.stack ? r.lines.join("\n") : r.lines.join(" "))), ask: "" }, answer: set.map((r, i) => `${i + 1} ${r.answer}`).join(". "), score: "____ / 4" },
      keys: [{ kind: "game", key: `wild:${variant}` }],
      check: set.map((r) => `${r.lines.join("/")} = ${r.answer}`),
    };
  }
  // Tiny map mystery: six real towns as lettered dots; three direction clues point to exactly one.
  for (let attempt = 0; attempt < 80; attempt++) {
    const towns = shuffle(rnd, TOWNS).slice(0, 6);
    const target = towns[0]!;
    const named = towns.slice(1);
    const clues: { text: string; ok: (t: (typeof TOWNS)[number]) => boolean }[] = [];
    for (const n of shuffle(rnd, named)) {
      const north = target.lat > n.lat + 0.02;
      const south = target.lat < n.lat - 0.02;
      const east = target.lon > n.lon + 0.02;
      const west = target.lon < n.lon - 0.02;
      if (north) clues.push({ text: `It's north of ${n.name}.`, ok: (t) => t.lat > n.lat + 0.02 });
      else if (south) clues.push({ text: `It's south of ${n.name}.`, ok: (t) => t.lat < n.lat - 0.02 });
      if (east) clues.push({ text: `It's east of ${n.name}.`, ok: (t) => t.lon > n.lon + 0.02 });
      else if (west) clues.push({ text: `It's west of ${n.name}.`, ok: (t) => t.lon < n.lon - 0.02 });
    }
    const chosen: typeof clues = [];
    for (const cl of shuffle(rnd, clues)) {
      if (chosen.length === 3) break;
      const before = towns.filter((t) => chosen.every((c) => c.ok(t))).length;
      if (towns.filter((t) => [...chosen, cl].every((c) => c.ok(t))).length < before) chosen.push(cl);
    }
    const fits = towns.filter((t) => chosen.every((c) => c.ok(t)));
    if (chosen.length !== 3 || fits.length !== 1 || fits[0] !== target) continue;
    const letters = "ABCDEF";
    const dots = shuffle(rnd, towns);
    return {
      game: {
        type: "wildcard",
        title: "Where's the dodo?",
        intro: "Dodo is hiding in one of six real Ventura County towns. North is up. Use the clues and the dots; the names are under the fold.",
        body: { kind: "wildcard", variant: "map", lines: [...dots.map((t, i) => `${letters[i]}|${t.lat}|${t.lon}|${t.name}`), ...chosen.map((c) => `clue|${c.text}`)], ask: "Dodo is at dot ____" },
        answer: `${letters[dots.indexOf(target)]} (${target.name}). Dots: ${dots.map((t, i) => `${letters[i]} ${t.name}`).join(", ")}.`,
      },
      keys: [{ kind: "game", key: `wild:map` }, { kind: "game", key: `map:${target.name}` }],
      check: [`target ${target.name}`, ...chosen.map((c) => c.text)],
    };
  }
  return makeWildcard(seeded(`${rnd()}`), null);
}

export function makeMainGame(type: GameType, seed: string, f: Freshness | null): GameResult | null {
  const rnd = seeded(`main:${type}:${seed}`);
  switch (type) {
    case "macros":
      return makeMacros(rnd, f);
    case "deduction":
      return makeDeduction(rnd);
    case "timeline":
      return makeTimeline(rnd, f);
    case "mystery":
      return makeMystery(rnd);
    case "higherlower":
      return makeHigherLower(rnd, f);
    case "wildcard":
      return makeWildcard(rnd, f);
  }
}
