// The word hunt: 10–12 learnable words in a 14–16 square grid, all eight directions. Four rotating modes:
//   saved        find the words from the list
//   clues        the list is hidden behind clues; the words are found from their definitions
//   message      circled letters not used by any word spell a hidden word or phrase
//   definitions  definition-first: read the clue, guess the word, then find it
// A separate solver (solveHunt) re-finds every word and the message from the grid alone; generation retries with
// deterministic seeds until the solver agrees, and falls back to a known-good straight layout if it never does.
import { seeded } from "../puzzles.js";
import type { HuntMode, WordHunt, WordHuntEntry } from "./types.js";

export const DIRS8: [number, number][] = [
  [0, 1], [1, 0], [1, 1], [-1, 1], [0, -1], [-1, 0], [-1, -1], [1, -1],
];

const FILL = "AAAABCDEEEEEFGHIIIIKLMNNNOOOOPRRRSSSTTTUUWY";

export interface HuntInput {
  mode: HuntMode;
  size: number;
  entries: WordHuntEntry[];
  message?: string;
  messageHint?: string;
  questions?: { q: string; a: string }[];
}

export interface Solved {
  found: Map<string, { r: number; c: number; dr: number; dc: number }[]>;
  message?: string;
}

/** Find every occurrence of each token in the grid (both directions count; a palindrome counts once). */
export function solveHunt(grid: string[], tokens: string[], circled?: [number, number][]): Solved {
  const n = grid.length;
  const at = (r: number, c: number) => (r >= 0 && c >= 0 && r < n && c < n ? grid[r]![c]! : "");
  const found = new Map<string, { r: number; c: number; dr: number; dc: number }[]>();
  const used = new Set<string>();
  for (const t of tokens) {
    const hits: { r: number; c: number; dr: number; dc: number }[] = [];
    const seenPaths = new Set<string>();
    for (let r = 0; r < n; r++)
      for (let c = 0; c < n; c++)
        for (const [dr, dc] of DIRS8) {
          let ok = true;
          for (let k = 0; k < t.length && ok; k++) if (at(r + dr * k, c + dc * k) !== t[k]) ok = false;
          if (!ok) continue;
          const cells = Array.from({ length: t.length }, (_, k) => `${r + dr * k},${c + dc * k}`);
          const path = [...cells].sort().join("|");
          if (seenPaths.has(path)) continue;
          seenPaths.add(path);
          hits.push({ r, c, dr, dc });
          cells.forEach((x) => used.add(x));
        }
    found.set(t, hits);
  }
  let message: string | undefined;
  if (circled) {
    message = circled
      .filter(([r, c]) => !used.has(`${r},${c}`))
      .sort((a, b) => a[0] - b[0] || a[1] - b[1])
      .map(([r, c]) => grid[r]![c])
      .join("");
  }
  return { found, message };
}

interface Built {
  grid: string[];
  key: WordHunt["key"];
  placed: WordHuntEntry[];
  circled: [number, number][];
}

function attempt(input: HuntInput, seed: string): Built | null {
  const { size } = input;
  const rnd = seeded(seed);
  const cells: string[] = new Array(size * size).fill("");
  const key: WordHunt["key"] = [];
  const placed: WordHuntEntry[] = [];
  // Longest first; each word tries many spots, preferring a direction mix (not all left-to-right).
  const order = [...input.entries].sort((a, b) => b.token.length - a.token.length);
  for (const e of order) {
    const t = e.token;
    if (t.length > size) continue;
    let done = false;
    for (let tries = 0; tries < 400 && !done; tries++) {
      const [dr, dc] = DIRS8[Math.floor(rnd() * DIRS8.length)]!;
      const r0 = Math.floor(rnd() * size);
      const c0 = Math.floor(rnd() * size);
      const r1 = r0 + dr * (t.length - 1);
      const c1 = c0 + dc * (t.length - 1);
      if (r1 < 0 || r1 >= size || c1 < 0 || c1 >= size) continue;
      let fits = true;
      let overlap = 0;
      for (let k = 0; k < t.length && fits; k++) {
        const cell = cells[(r0 + dr * k) * size + c0 + dc * k];
        if (cell && cell !== t[k]) fits = false;
        if (cell) overlap++;
      }
      if (!fits || overlap > 2) continue;
      for (let k = 0; k < t.length; k++) cells[(r0 + dr * k) * size + c0 + dc * k] = t[k]!;
      key.push({ token: t, r: r0, c: c0, dr, dc });
      placed.push(e);
      done = true;
    }
  }
  // The hidden message goes into empty cells spread through the grid, in reading order, and gets circled.
  const circled: [number, number][] = [];
  if (input.mode === "message" && input.message) {
    const msg = input.message.toUpperCase().replace(/[^A-Z]/g, "");
    const empty = cells.map((v, i) => (v ? -1 : i)).filter((i) => i >= 0);
    if (empty.length < msg.length + 10) return null;
    const step = empty.length / msg.length;
    for (let k = 0; k < msg.length; k++) {
      const i = empty[Math.min(empty.length - 1, Math.floor(k * step + rnd() * step * 0.6))]!;
      if (cells[i]) return null;
      cells[i] = msg[k]!;
      circled.push([Math.floor(i / size), i % size]);
    }
    // Decoy circles on letters that belong to words: the reader strikes them once the word is found.
    const wordCells = key.flatMap((p) => Array.from({ length: p.token.length }, (_, k) => [p.r + p.dr * k, p.c + p.dc * k] as [number, number]));
    const decoys = wordCells.sort(() => rnd() - 0.5).slice(0, Math.max(4, Math.round(msg.length * 0.8)));
    for (const d of decoys) if (!circled.some(([r, c]) => r === d[0] && c === d[1])) circled.push(d);
    circled.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  }
  for (let i = 0; i < cells.length; i++) if (!cells[i]) cells[i] = FILL[Math.floor(rnd() * FILL.length)]!;
  const grid = Array.from({ length: size }, (_, r) => cells.slice(r * size, (r + 1) * size).join(""));
  return { grid, key, placed, circled };
}

/** Check a built hunt with the independent solver: each placed word exactly once, the message reads right. */
export function verifyHunt(h: Pick<WordHunt, "grid" | "entries" | "message" | "mode"> & { circled?: [number, number][] }): string[] {
  const problems: string[] = [];
  const tokens = h.entries.map((e) => e.token);
  const s = solveHunt(h.grid, tokens, h.mode === "message" ? h.circled : undefined);
  for (const t of tokens) {
    const n = s.found.get(t)?.length ?? 0;
    if (n !== 1) problems.push(`${t} found ${n} times`);
  }
  // A token hidden inside another placed token would read twice; also catch accidental duplicates.
  if (h.mode === "message" && h.message) {
    const want = h.message.toUpperCase().replace(/[^A-Z]/g, "");
    if (s.message !== want) problems.push(`message reads ${s.message} not ${want}`);
  }
  if (new Set(tokens).size !== tokens.length) problems.push("duplicate tokens");
  return problems;
}

/** Straight rows, every other one reversed: always solvable, used only if random layouts keep failing. */
function knownGood(input: HuntInput): Built {
  const size = input.size;
  const rows: string[] = [];
  const key: WordHunt["key"] = [];
  const placed: WordHuntEntry[] = [];
  const rnd = seeded(`kg:${input.entries.map((e) => e.token).join()}`);
  const entries = input.entries.filter((e) => e.token.length <= size).slice(0, Math.floor(size / 2));
  for (let r = 0; r < size; r++) {
    const e = r % 2 === 0 ? entries[r / 2] : undefined;
    let row = Array.from({ length: size }, () => FILL[Math.floor(rnd() * FILL.length)]!);
    if (e) {
      const rev = (r / 2) % 2 === 1;
      const t = rev ? [...e.token].reverse().join("") : e.token;
      const c0 = Math.floor(rnd() * (size - t.length + 1));
      row.splice(c0, t.length, ...t);
      key.push(rev ? { token: e.token, r, c: c0 + t.length - 1, dr: 0, dc: -1 } : { token: e.token, r, c: c0, dr: 0, dc: 1 });
      placed.push(e);
    }
    rows.push(row.join(""));
  }
  return { grid: rows, key, placed, circled: [] };
}

export function makeHunt(input: HuntInput, seed: string): WordHunt & { circled: [number, number][]; attempts: number; fallback: boolean } {
  let entries = input.entries;
  for (let a = 0; a < 40; a++) {
    const b = attempt({ ...input, entries }, `hunt:${seed}:${a}`);
    if (!b) continue;
    const hunt = { mode: input.mode, grid: b.grid, entries: b.placed, message: input.mode === "message" ? input.message : undefined, circled: b.circled };
    if (verifyHunt(hunt).length) continue;
    // Words that didn't fit are dropped from the list: never advertise a word that isn't in the grid.
    if (b.placed.length < Math.min(10, input.entries.length) && a < 30) continue;
    return finish(input, b, a + 1, false);
  }
  entries = input.entries;
  const b = knownGood({ ...input, entries, mode: input.mode === "message" ? "saved" : input.mode });
  return finish({ ...input, mode: input.mode === "message" ? "saved" : input.mode }, b, 41, true);
}

function finish(input: HuntInput, b: Built, attempts: number, fallback: boolean) {
  const keepQ = (input.questions ?? []).filter((q) => b.placed.some((p) => p.term === q.a || p.token === q.a.toUpperCase().replace(/[^A-Z]/g, "")));
  return {
    mode: input.mode,
    size: input.size,
    grid: b.grid,
    entries: b.placed,
    message: input.mode === "message" ? input.message : undefined,
    messageHint: input.mode === "message" ? input.messageHint : undefined,
    key: b.key,
    questions: keepQ,
    circled: b.circled,
    attempts,
    fallback,
  };
}
