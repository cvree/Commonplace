// The typed Dodo Daily issue. Candidates are gathered and ranked first (plan.ts), then laid out (layout/).
// Everything an issue prints is in here, so a snapshot can be saved before delivery and reprinted unchanged.

export const EDITION_VERSION = "paper-1";

/** Subject areas the lead stories rotate through. */
export type Subject =
  | "marine"
  | "biotech"
  | "health"
  | "wildlife"
  | "behavior"
  | "technology"
  | "music"
  | "history"
  | "language"
  | "fitness"
  | "food"
  | "ai"
  | "making"
  | "space"
  | "earth"
  | "world"
  | "local";

/** Where a personal fact came from. Kept private: printed pages never show it, "Why this?" does. */
export interface Evidence {
  /** What the fact supports, e.g. "goal:2", "story:p2", "vocab:jevons paradox". */
  ref: string;
  source: string; // a source role: "goals", "vocab", "quotes", "calendar", "reminders", "saves", "today", …
  channelId?: string;
  messageId?: string;
  /** A short excerpt (≤ 120 chars) for the private "Why this?" view. Never printed. */
  excerpt?: string;
  reason: string;
}

export interface Goal {
  text: string;
  /** A writable question or short objective line under the goal. */
  prompt?: string;
  /** "Current page _____": book goals only, never a quota. */
  pageLine?: boolean;
}

export interface Task {
  text: string;
}

export interface ScheduleRow {
  time?: string;
  text?: string;
  optional?: boolean;
}

export interface Coming {
  /** "Mon 28" */
  day: string;
  time?: string;
  text: string;
}

export interface Forecast {
  label: string; // "Today", "Monday"
  summary: string; // "Sunny"
  high: number;
  low: number;
  /** Only when supported by the forecast: "Gusts to 35 mph", "Rain after 2 pm". */
  note?: string;
  icon: "sun" | "partly" | "cloud" | "rain" | "wind" | "fog";
}

export interface PlannerPage {
  weekday: string;
  dateLine: string; // "SUNDAY, DECEMBER 27, 2026"
  place: string;
  forecast: Forecast[]; // 0–2
  goals: Goal[]; // exactly 3
  tasks: Task[]; // prefilled, ≤ 3
  schedule: ScheduleRow[]; // ≈ 10, mostly blank
  coming: Coming[];
  /** One bottom strip: a dated habit summary, a rediscovered save, or the Sunday reflection. */
  footer?: { label: string; parts: string[] };
}

export interface Source {
  name: string;
  url?: string;
  /** When the source was published or last checked: "Dec. 26". */
  date?: string;
}

export interface Story {
  id: string; // stable topic id for the freshness ledger
  subject: Subject;
  kicker: string; // "NATURAL HISTORY"
  headline: string;
  dek?: string;
  paragraphs: string[];
  /** An optional thing to guess, notice or try. Its answer goes in the fold. */
  aside?: { title: string; prompt: string; answerLine?: string; answer?: string };
  figure?: FigureSpec;
  sources: Source[];
  /** A QR target worth scanning and its label. */
  qr?: { url: string; label: string };
  /** "timeless" stories are evergreen reserve; "current" ones came from a dated feed. */
  freshness: "current" | "timeless" | "save";
  angle: string; // "mechanism", "reversal", "explainer", "number", …
  publishedAt?: number;
}

export type FigureSpec =
  | { kind: "drawing"; id: string; labels?: { text: string; x: number; y: number }[]; caption?: string }
  | { kind: "number"; value: string; caption: string }
  | { kind: "bars"; title: string; bars: { label: string; value: number; display: string }[] }
  | { kind: "map"; place: string; caption: string };

export interface Listing {
  id: string;
  title: string;
  when: string; // "TOMORROW · 10 AM–2 PM"
  price: string; // "FREE", "$12", "$20–25"
  venue: string;
  blurb: string;
  url?: string;
  qrLabel?: string;
  /** Unix ms of the start. */
  start: number;
  paid: boolean;
  optionalToday?: boolean;
}

export interface WordHuntEntry {
  /** The word as hidden: letters only, upper case. */
  token: string;
  /** The full learning term ("Jevons paradox"). */
  term: string;
  clue?: string;
  saved: boolean;
}

export type HuntMode = "saved" | "clues" | "message" | "definitions";

export interface WordHunt {
  mode: HuntMode;
  size: number;
  grid: string[]; // rows
  entries: WordHuntEntry[];
  /** Hidden leftover message for "message" mode. */
  message?: string;
  messageHint?: string;
  /** Placement key: start row/col and direction per token. */
  key: { token: string; r: number; c: number; dr: number; dc: number }[];
  /** Clue questions printed beside the grid ("Can you name it?"), answered in the fold. */
  questions: { q: string; a: string }[];
  /** "message" mode: the circled cells (row, col). */
  circled?: [number, number][];
}

export interface Conversion {
  from: string; // "2½ cups"
  unit: string; // "fl oz"
  answer: string; // "20 fl oz"
  round?: string; // "nearest 0.1"
}

export interface WordFitScene {
  scene: string;
  choices: string[]; // 3
  answer: number;
  why: string;
  term: string;
  /** Ledger key for this scene (term + scene), so a dropped scene can be pruned. */
  sceneId?: string;
}

export interface MainGame {
  type: GameType;
  title: string;
  intro: string;
  /** Typed body for the layout. */
  body: GameBody;
  answer: string;
  /** Extra answer lines for the fold. */
  explain?: string;
  score?: string;
  sources?: string[];
}

export type GameType = "macros" | "deduction" | "timeline" | "mystery" | "higherlower" | "wildcard";

export type GameBody =
  | { kind: "macros"; foods: { name: string; serving: string }[] }
  | { kind: "deduction"; slots: number; slotLabel: string; items: string[]; clues: string[] }
  | { kind: "timeline"; events: { label: string; letter: string }[] }
  | { kind: "mystery"; suspects: { name: string; note: string }[]; clues: string[]; question: string }
  | { kind: "higherlower"; pairs: { a: string; b: string; ask: string }[] }
  | { kind: "wildcard"; variant: "impossible" | "rebus" | "map"; lines: string[]; ask: string };

export interface ScratchPage {
  title: string; // "THE SUNDAY SCRATCHPAD"
  main: MainGame;
  conversions: { title: string; note: string; rows: Conversion[] };
  math: { title: string; question: string; blanks: string[]; answer: string };
  grammar: {
    title: string;
    sentence: string;
    adjective: string;
    adverb: string;
    devices: string[]; // the A/B/C options
    lines: { text: string; answer: string }[];
  };
  wordFit: { title: string; scenes: WordFitScene[] };
  quote?: { text: string; by?: string };
}

export interface FoldAnswer {
  label: string;
  text: string;
}

export interface Issue {
  version: string;
  issueId: string; // guild:user:planDate:version
  planDate: string; // the day the paper is FOR (YYYY-MM-DD)
  activityDate: string; // the day whose activity it reflects (usually planDate - 1)
  generatedAt: number;
  cutoff: number; // nothing published after this may appear
  timeZone: string;
  sunday: boolean;
  planner: PlannerPage;
  /** Page 2 and page 3 lead stories (the better one leads page 2 unless it's the illustrated science piece). */
  news: { lead: Story; listings: Listing[]; brief?: { line: string }; second?: Story; later?: { id: string; when: string; title: string; price: string; town: string }[] };
  discover: { story: Story; hunt: WordHunt };
  scratch: ScratchPage;
  fold: FoldAnswer[];
  /** Private: never printed. */
  evidence: Evidence[];
  /** Private QA: the full key (grid coordinates etc.) and source manifest. */
  privateKey: { section: string; lines: string[] }[];
  manifest: { item: string; source: string; url?: string; checked?: string }[];
  /** Ledger entries this issue will record when it's delivered. */
  ledger: LedgerItem[];
  sampleNote?: string;
}

export type LedgerKind = "goal" | "story" | "angle" | "subject" | "game" | "food" | "vocab" | "quote" | "event" | "club" | "hunt-mode" | "figure" | "math" | "grammar" | "conversion";

export interface LedgerItem {
  kind: LedgerKind;
  key: string;
  /** Normalized title for similarity checks. */
  text?: string;
}
