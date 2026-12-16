// Brain puzzles for the printout. All made here from the date, so no AI, and yesterday's answers can be rebuilt.

/** A small seeded random number generator (mulberry32), so the same day always gives the same puzzles. */
export function seeded(seed: string): () => number {
  let h = 1779033703 ^ seed.length;
  for (let i = 0; i < seed.length; i++) {
    h = Math.imul(h ^ seed.charCodeAt(i), 3432918353);
    h = (h << 13) | (h >>> 19);
  }
  let a = h >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function shuffle<T>(arr: T[], rnd: () => number): T[] {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [a[i], a[j]] = [a[j]!, a[i]!];
  }
  return a;
}

// ---------- sudoku ----------

export interface Sudoku {
  /** 81 cells, 0 = blank. */
  puzzle: number[];
  solution: number[];
  level: "easy" | "medium" | "tricky";
}

function canPlace(g: number[], i: number, v: number): boolean {
  const r = Math.floor(i / 9);
  const c = i % 9;
  for (let k = 0; k < 9; k++) {
    if (g[r * 9 + k] === v || g[k * 9 + c] === v) return false;
  }
  const br = r - (r % 3);
  const bc = c - (c % 3);
  for (let y = 0; y < 3; y++) for (let x = 0; x < 3; x++) if (g[(br + y) * 9 + bc + x] === v) return false;
  return true;
}

function fill(g: number[], rnd: () => number): boolean {
  const i = g.indexOf(0);
  if (i < 0) return true;
  for (const v of shuffle([1, 2, 3, 4, 5, 6, 7, 8, 9], rnd)) {
    if (canPlace(g, i, v)) {
      g[i] = v;
      if (fill(g, rnd)) return true;
      g[i] = 0;
    }
  }
  return false;
}

/** How many solutions, stopping at `limit`. */
export function countSolutions(g: number[], limit = 2): number {
  const i = g.indexOf(0);
  if (i < 0) return 1;
  let n = 0;
  for (let v = 1; v <= 9 && n < limit; v++) {
    if (canPlace(g, i, v)) {
      g[i] = v;
      n += countSolutions(g, limit - n);
      g[i] = 0;
    }
  }
  return n;
}

/** A sudoku with exactly one answer. Easier early in the week, trickier on the weekend. */
export function makeSudoku(seed: string, level: Sudoku["level"] = "easy"): Sudoku {
  const rnd = seeded(`sudoku:${seed}`);
  const solution = new Array<number>(81).fill(0);
  fill(solution, rnd);
  const puzzle = [...solution];
  const keep = { easy: 40, medium: 33, tricky: 28 }[level];
  let filled = 81;
  for (const i of shuffle([...Array(81).keys()], rnd)) {
    if (filled <= keep) break;
    const v = puzzle[i]!;
    puzzle[i] = 0;
    if (countSolutions([...puzzle]) !== 1) puzzle[i] = v;
    else filled--;
  }
  return { puzzle, solution, level };
}

export function sudokuLevel(weekday: number): Sudoku["level"] {
  return weekday === 0 || weekday === 6 ? "tricky" : weekday >= 3 ? "medium" : "easy";
}

// ---------- word search ----------

export interface WordSearch {
  size: number;
  grid: string[];
  words: string[];
}

const DIRS = [
  [0, 1],
  [1, 0],
  [1, 1],
  [-1, 1],
] as const;

export const FALLBACK_WORDS = [
  "COFFEE", "SUNRISE", "GARDEN", "PUZZLE", "BLANKET", "PIZZA", "RAINBOW", "COOKIE", "PILLOW", "CANDLE",
  "MUSIC", "OCEAN", "PLANET", "WALRUS", "MAPLE", "PICNIC", "LANTERN", "ORANGE", "TEACUP", "MEADOW",
  "DODO", "KITTEN", "SNACK", "THUNDER", "VELVET", "BREEZE", "COMET", "MANGO", "BALLOON", "CASTLE",
];

/** Turn the day's words (games, apps, habits, saves) into clean puzzle words. */
export function puzzleWords(raw: string[], rnd: () => number, want = 10, maxLen = 11, avoid: string[] = []): string[] {
  const seen = new Set<string>();
  const mine: string[] = [];
  for (const r of raw) {
    for (const w of r.toUpperCase().normalize("NFD").replace(/[^A-Z\s]/g, " ").split(/\s+/)) {
      if (w.length < 4 || w.length > maxLen || seen.has(w) || STOP.has(w)) continue;
      seen.add(w);
      mine.push(w);
    }
  }
  const picked = shuffle(mine, rnd).slice(0, Math.min(6, want));
  for (const w of shuffle(FALLBACK_WORDS, rnd)) {
    if (picked.length >= want) break;
    if (!seen.has(w) && !avoid.includes(w)) picked.push(w);
  }
  return picked;
}

const STOP = new Set(["THIS", "THAT", "WITH", "FROM", "YOUR", "HAVE", "WHAT", "WHEN", "JUST", "LIKE", "INTO", "ABOUT", "SOME", "THEY", "WILL", "THEM", "THAN", "THEN", "BEEN", "WERE", "MORE", "ALSO", "OVER", "ONLY", "VERY", "EACH", "MUCH"]);

export function makeWordSearch(seed: string, words: string[], size = 13): WordSearch {
  const rnd = seeded(`words:${seed}`);
  const grid = new Array<string>(size * size).fill("");
  const placed: string[] = [];
  for (const word of [...words].sort((a, b) => b.length - a.length)) {
    if (word.length > size) continue;
    let ok = false;
    for (let tries = 0; tries < 200 && !ok; tries++) {
      const [dy, dx] = DIRS[Math.floor(rnd() * DIRS.length)]!;
      const w = rnd() < 0.25 ? [...word].reverse().join("") : word;
      const r0 = Math.floor(rnd() * size);
      const c0 = Math.floor(rnd() * size);
      const rEnd = r0 + dy * (w.length - 1);
      const cEnd = c0 + dx * (w.length - 1);
      if (rEnd < 0 || rEnd >= size || cEnd >= size) continue;
      let fits = true;
      for (let k = 0; k < w.length && fits; k++) {
        const cell = grid[(r0 + dy * k) * size + c0 + dx * k];
        if (cell && cell !== w[k]) fits = false;
      }
      if (!fits) continue;
      for (let k = 0; k < w.length; k++) grid[(r0 + dy * k) * size + c0 + dx * k] = w[k]!;
      ok = true;
    }
    if (ok) placed.push(word);
  }
  const letters = "AAABCDEEEEFGHIIIKLMNNOOOPRRSSTTTUUWY";
  for (let i = 0; i < grid.length; i++) if (!grid[i]) grid[i] = letters[Math.floor(rnd() * letters.length)]!;
  return { size, grid, words: placed.sort() };
}

// ---------- scramble ----------

/** Mixed-up letters of a word, never the word itself. */
export function scramble(word: string, rnd: () => number): string {
  if (new Set(word).size < 2) return word;
  let out = word;
  for (let i = 0; i < 20 && out === word; i++) out = shuffle([...word], rnd).join("");
  return out;
}

// ---------- riddles and jokes ----------

export const RIDDLES: [string, string][] = [
  ["What has keys but can't open locks?", "A piano"],
  ["What gets wetter the more it dries?", "A towel"],
  ["What has a neck but no head?", "A bottle"],
  ["What can you catch but not throw?", "A cold"],
  ["What has many teeth but can't bite?", "A comb"],
  ["What goes up but never comes down?", "Your age"],
  ["What has one eye but can't see?", "A needle"],
  ["What can travel around the world while staying in a corner?", "A stamp"],
  ["The more you take, the more you leave behind. What are they?", "Footsteps"],
  ["What has hands but can't clap?", "A clock"],
  ["What is full of holes but still holds water?", "A sponge"],
  ["What begins with T, ends with T, and has T in it?", "A teapot"],
  ["What can you break, even if you never pick it up or touch it?", "A promise"],
  ["What has a thumb and four fingers but isn't alive?", "A glove"],
  ["What month of the year has 28 days?", "All of them"],
  ["I'm tall when I'm young and short when I'm old. What am I?", "A candle"],
  ["What has words but never speaks?", "A book"],
  ["What runs all around a backyard yet never moves?", "A fence"],
  ["What can fill a room but takes up no space?", "Light"],
  ["If you drop me I'm sure to crack, but smile at me and I'll smile back. What am I?", "A mirror"],
  ["What has a bottom at the top?", "Your legs"],
  ["What kind of band never plays music?", "A rubber band"],
  ["What has 13 hearts but no other organs?", "A deck of cards"],
  ["Where does today come before yesterday?", "In the dictionary"],
  ["What invention lets you look right through a wall?", "A window"],
  ["What building has the most stories?", "The library"],
  ["What is always in front of you but can't be seen?", "The future"],
  ["What can you hold in your left hand but not in your right?", "Your right elbow"],
  ["What gets bigger the more you take away from it?", "A hole"],
  ["What has a head and a tail but no body?", "A coin"],
];

export const JOKES: string[] = [
  "Why did the scarecrow win an award? He was outstanding in his field.",
  "I'm reading a book about anti-gravity. It's impossible to put down.",
  "Why don't eggs tell jokes? They'd crack each other up.",
  "What do you call a fake noodle? An impasta.",
  "Why did the bicycle fall over? It was two-tired.",
  "What do you call a bear with no teeth? A gummy bear.",
  "Why can't you give Elsa a balloon? She'll let it go.",
  "How does a penguin build its house? Igloos it together.",
  "What did the ocean say to the beach? Nothing, it just waved.",
  "Why do bees have sticky hair? They use honeycombs.",
  "What do you call a sleeping dinosaur? A dino-snore.",
  "Why did the math book look sad? It had too many problems.",
  "What did one wall say to the other? I'll meet you at the corner.",
  "Why are ghosts bad liars? You can see right through them.",
  "What's orange and sounds like a parrot? A carrot.",
  "Why did the coffee file a police report? It got mugged.",
  "What do you call cheese that isn't yours? Nacho cheese.",
  "Why did the golfer bring two pairs of pants? In case he got a hole in one.",
  "How do you organize a space party? You planet.",
  "Why don't skeletons fight each other? They don't have the guts.",
  "What did the grape do when it got stepped on? Let out a little wine.",
  "Why was the broom late? It over-swept.",
  "What do you call a dodo that tells jokes? Extinct-ly hilarious.",
  "Why did the cookie go to the doctor? It felt crummy.",
  "What do lawyers wear to court? Lawsuits.",
];

export interface Daily {
  sudoku: Sudoku;
  words: WordSearch;
  scrambles: { mixed: string; answer: string }[];
  riddle: [string, string];
  joke: string;
  /** Yesterday's answers, rebuilt from yesterday's seed. */
  yesterday: { sudoku: Sudoku; riddle: [string, string]; scrambles: string[] };
}

function indexFor(seed: string, n: number): number {
  return Math.floor(seeded(`pick:${seed}`)() * n);
}

function scramblesFor(seed: string): { mixed: string; answer: string }[] {
  const rnd = seeded(`scramble:${seed}`);
  return shuffle(FALLBACK_WORDS.filter((w) => w.length <= 7), rnd)
    .slice(0, 3)
    .map((w) => ({ mixed: scramble(w, rnd), answer: w }));
}

/** Everything puzzle-shaped for one day. `seed` is usually the date plus the person, `prevSeed` the day before. */
export function dailyPuzzles(seed: string, prevSeed: string, weekday: number, rawWords: string[]): Daily {
  const scrambles = scramblesFor(seed);
  const words = puzzleWords(rawWords, seeded(`wordpick:${seed}`), 10, 11, scrambles.map((s) => s.answer));
  const ws = makeWordSearch(seed, words);
  return {
    sudoku: makeSudoku(seed, sudokuLevel(weekday)),
    words: ws,
    scrambles,
    riddle: RIDDLES[indexFor(seed, RIDDLES.length)]!,
    joke: JOKES[indexFor(`joke:${seed}`, JOKES.length)]!,
    yesterday: {
      sudoku: makeSudoku(prevSeed, sudokuLevel((weekday + 6) % 7)),
      riddle: RIDDLES[indexFor(prevSeed, RIDDLES.length)]!,
      scrambles: scramblesFor(prevSeed).map((s) => s.answer),
    },
  };
}
