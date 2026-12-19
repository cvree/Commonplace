// Freshness is a feature: a small ledger of what each issue printed, checked with normalized keys AND text
// similarity, so a paraphrased headline doesn't count as new. No embeddings: word-trigram overlap is enough to
// catch "Why France's school fund didn't end protests" vs "Why a school repair fund didn't end the protests".
import { seeded } from "../puzzles.js";
import { addDays } from "../life/schedule.js";
import { daysBetween } from "./dates.js";
import type { LedgerRow } from "./store.js";
import type { GameType, LedgerKind } from "./types.js";

/** Suppression windows in days (starting defaults; tune after previews). */
export const WINDOWS: Record<LedgerKind, number> = {
  goal: 0,
  story: 30,
  angle: 1,
  subject: 1,
  game: 1,
  food: 14,
  vocab: 0, // spaced review decides
  quote: 60,
  event: 30,
  club: 14,
  "hunt-mode": 1,
  figure: 1,
  math: 30,
  grammar: 30,
  conversion: 30,
};

const STOP = new Set("a an the of to in on for and or but is are was were be been it its this that why how what when who with from by at as into than then".split(" "));

export function normalize(s: string): string {
  return s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9\s]/g, " ")
    .split(/\s+/)
    .filter((w) => w && !STOP.has(w))
    .map((w) => (w.length > 4 ? w.replace(/(ing|ed|es|s)$/, "") : w))
    .join(" ");
}

function shingles(s: string): Set<string> {
  const w = normalize(s).split(" ").filter(Boolean);
  const out = new Set<string>(w); // unigrams keep short titles comparable
  for (let i = 0; i + 1 < w.length; i++) out.add(`${w[i]} ${w[i + 1]}`);
  return out;
}

/** 0–1: how much two titles say the same thing. ≥ 0.5 is treated as the same item. */
export function similarity(a: string, b: string): number {
  const A = shingles(a);
  const B = shingles(b);
  if (!A.size || !B.size) return 0;
  let inter = 0;
  for (const x of A) if (B.has(x)) inter++;
  return inter / Math.min(A.size, B.size) * (2 * inter / (A.size + B.size)) ** 0.5;
}

export const SAME = 0.5;

export class Freshness {
  constructor(
    private rows: LedgerRow[],
    readonly planDate: string,
  ) {}

  /** Rows of a kind within the last `days` days before the plan date. */
  recent(kind: LedgerKind, days: number): LedgerRow[] {
    return this.rows.filter((r) => r.kind === kind && daysBetween(r.plan_date, this.planDate) <= days && daysBetween(r.plan_date, this.planDate) > 0);
  }

  /** The most recent day a key (or similar text) was used, as days ago; null if never in the ledger. */
  lastUsed(kind: LedgerKind, key: string, text?: string): number | null {
    let best: number | null = null;
    for (const r of this.rows) {
      if (r.kind !== kind) continue;
      const same = r.key === key || (text && r.text && similarity(text, r.text) >= SAME);
      if (!same) continue;
      const ago = daysBetween(r.plan_date, this.planDate);
      if (ago > 0 && (best === null || ago < best)) best = ago;
    }
    return best;
  }

  /** True when the item wasn't used inside its window. */
  fresh(kind: LedgerKind, key: string, text?: string, window = WINDOWS[kind]): boolean {
    const ago = this.lastUsed(kind, key, text);
    return ago === null || ago > window;
  }

  /** Yesterday's value of a one-per-issue kind (game type, lead subject…). */
  yesterday(kind: LedgerKind): string[] {
    const y = addDays(this.planDate, -1);
    return this.rows.filter((r) => r.kind === kind && r.plan_date === y).map((r) => r.key);
  }

  count(kind: LedgerKind, key: string, days: number): number {
    return this.recent(kind, days).filter((r) => r.key === key).length;
  }
}

/**
 * The main game for a day, from a rolling balanced bag: Guess the Macros about twice a week, every other type
 * about once. Never yesterday's type. Picks the type most "owed" over the last 6 days, ties broken by a seeded
 * shuffle so it isn't the same every Monday. Rolling, so there's no boundary where a bag restarts and repeats.
 */
export const GAME_TARGETS: Record<GameType, number> = { macros: 2, deduction: 1, timeline: 1, mystery: 1, higherlower: 1, wildcard: 1 };

export function pickGameType(f: Freshness, seed: string, unavailable: Set<GameType> = new Set()): GameType[] {
  const rnd = seeded(`bag:${seed}`);
  const yesterday = new Set(f.yesterday("game"));
  const types = (Object.keys(GAME_TARGETS) as GameType[]).filter((t) => !unavailable.has(t));
  const scored = types.map((t) => {
    const used = f.count("game", t, 6);
    const owed = GAME_TARGETS[t] * (6 / 7) - used;
    return { t, score: (yesterday.has(t) ? -100 : 0) + owed + rnd() * 0.3 };
  });
  return scored.sort((a, b) => b.score - a.score).map((s) => s.t);
}
