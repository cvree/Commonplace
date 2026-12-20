// The vocabulary index behind the word hunt and "Which word fits?". Terms come from #vocab-words posts, its
// threads (starter + replies), and learning saves. Multiword phrases are kept whole ("Jevons paradox", "per se"),
// so the hunt can hide JEVONS while the key and the quiz still teach the full term.
import { seeded } from "../puzzles.js";
import { daysBetween } from "./dates.js";
import type { Freshness } from "./freshness.js";
import type { WordFitScene } from "./types.js";

export interface Term {
  key: string; // normalized: "jevons paradox"
  term: string; // as written: "Jevons paradox"
  definition?: string;
  example?: string;
  messageId?: string;
  channelId?: string;
  saved: boolean;
  createdAt?: number;
}

export function termKey(s: string): string {
  return s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z\s'-]/g, "").replace(/\s+/g, " ").trim();
}

const LEAD = /^\s*(?:new\s+)?(?:vocab(?:ulary)?|word|term|phrase|word of the day|wotd)\s*[:\-–—]\s*/i;
const NOT_TERMS = new Set(["http", "https", "lol", "same", "this", "that", "thanks", "ok", "okay", "yes", "no"]);

/**
 * Terms in one post. Reads "term: meaning", "term - meaning", "term (meaning)", "term = meaning", and bare lines of
 * one to four words. Example sentences ("e.g. …", "Example: …", quoted lines) attach to the term above them.
 */
export function termsFromPost(content: string): Omit<Term, "saved">[] {
  const out: Omit<Term, "saved">[] = [];
  const lines = content
    .split(/\n+/)
    .map((l) => l.replace(/^[\s•\-*>\d.)]+/, "").replace(/[*_`~]/g, "").trim())
    .filter(Boolean);
  for (const raw of lines) {
    if (/^https?:\/\//.test(raw)) continue;
    const ex = raw.match(/^(?:e\.g\.|eg|example|ex|sentence|usage)\s*[:\-–—]?\s*(.{6,240})$/i) ?? raw.match(/^["“](.{6,240})["”]$/);
    if (ex && out.length) {
      out[out.length - 1]!.example ??= ex[1]!.replace(/^["“]|["”]$/g, "").trim();
      continue;
    }
    const t = raw.replace(LEAD, "");
    const m = t.match(/^([A-Za-z][A-Za-z'’-]*(?: [A-Za-z][A-Za-z'’-]*){0,3})\s*(?::|=|–|—|\s-\s|\()\s*(.{4,260}?)\)?\s*$/);
    if (m) {
      const term = m[1]!.trim();
      const def = m[2]!.replace(/^(?:means?|meaning|definition|def)\s*[:\-]?\s*/i, "").trim();
      if (!NOT_TERMS.has(term.toLowerCase()) && def && !termKey(def).startsWith(termKey(term))) {
        out.push({ key: termKey(term), term, definition: def[0]!.toUpperCase() + def.slice(1) });
        continue;
      }
    }
    if (/^[A-Za-z][A-Za-z'’-]{2,24}(?: [A-Za-z][A-Za-z'’-]{1,24}){0,3}$/.test(t) && !NOT_TERMS.has(t.toLowerCase())) {
      out.push({ key: termKey(t), term: t });
    }
  }
  const seen = new Set<string>();
  return out.filter((x) => x.key.length >= 3 && !seen.has(x.key) && seen.add(x.key));
}

/** The longest letters-only token of a term for hiding in a grid ("Jevons paradox" → JEVONS when it must be short). */
export function huntToken(term: string, maxLen: number): string | null {
  const parts = term.toUpperCase().normalize("NFD").replace(/[^A-Z\s]/g, "").split(/\s+/).filter(Boolean);
  const joined = parts.join("");
  if (joined.length >= 4 && joined.length <= maxLen) return joined;
  // Use the most distinctive word that fits: the proper name or the rarer word, not "EFFECT" or "PARADOX".
  const generic = new Set(["EFFECT", "PARADOX", "THEORY", "LAW", "BIAS", "PRINCIPLE", "SYNDROME", "FALLACY", "PER", "THE", "OF"]);
  const fit = parts.filter((p) => p.length >= 4 && p.length <= maxLen).sort((a, b) => Number(generic.has(a)) - Number(generic.has(b)) || b.length - a.length);
  return fit[0] ?? null;
}

/** How a term is listed beside the grid: when only one word of a phrase is hidden, that word is in capitals. */
export function huntLabel(term: string, token: string): string {
  const letters = term.toUpperCase().normalize("NFD").replace(/[^A-Z]/g, "");
  if (letters === token) return term;
  return term
    .split(/(\s+)/)
    .map((w) => (w.toUpperCase().normalize("NFD").replace(/[^A-Z]/g, "") === token ? w.toUpperCase() : w.toLowerCase()))
    .join("");
}

// ───────── spaced review ─────────

/** Days after a miss when a word comes back (with a different scene). */
export const REVIEW_STEPS = [1, 3, 7, 14];

export interface QuizRecord {
  term_key: string;
  plan_date: string;
  result: string; // printed | right | wrong
}

/** Terms due for review on planDate: missed words on their 1/3/7/14-day steps. A print alone is not "right". */
export function dueForReview(history: QuizRecord[], planDate: string): string[] {
  const byTerm = new Map<string, QuizRecord[]>();
  for (const h of history) byTerm.set(h.term_key, [...(byTerm.get(h.term_key) ?? []), h]);
  const due: string[] = [];
  for (const [k, rows] of byTerm) {
    const misses = rows.filter((r) => r.result === "wrong").sort((a, b) => a.plan_date.localeCompare(b.plan_date));
    if (!misses.length) continue;
    const lastMiss = misses[misses.length - 1]!.plan_date;
    const rightAfter = rows.some((r) => r.result === "right" && r.plan_date > lastMiss);
    const ago = daysBetween(lastMiss, planDate);
    if (REVIEW_STEPS.includes(ago) || (!rightAfter && ago > 14 && ago % 14 === 0)) due.push(k);
  }
  return due;
}

// ───────── picking the day's words ─────────

/**
 * Pick terms for the day: review terms first (a missed word with a new scene), then saved words not printed
 * recently (older neglected saves get a small boost), then ambitious new terms from the issue. Prefer an unused
 * term over repeating one the reader hasn't answered.
 */
export function pickTerms(saved: Term[], extra: Term[], f: Freshness, history: QuizRecord[], seed: string, want: number): { picked: Term[]; review: string[] } {
  const rnd = seeded(`terms:${seed}`);
  const due = new Set(dueForReview(history, f.planDate));
  const printedRecently = new Set(f.recent("vocab", 10).map((r) => r.key));
  const review = saved.filter((t) => due.has(t.key));
  const fresh = saved
    .filter((t) => !due.has(t.key) && !printedRecently.has(t.key))
    .map((t) => {
      // Older, never-printed saves get a boost: they're the ones the old 1,000-post window used to miss.
      const ageDays = t.createdAt ? Math.max(0, (Date.parse(`${f.planDate}T12:00:00Z`) - t.createdAt) / 86_400_000) : 0;
      const never = f.lastUsed("vocab", t.key) === null;
      return { t, score: rnd() + Math.min(0.6, ageDays / 365) + (never ? 0.4 : 0) };
    })
    .sort((a, b) => b.score - a.score)
    .map((x) => x.t);
  const fallback = saved.filter((t) => !due.has(t.key) && printedRecently.has(t.key));
  const extras = extra.filter((t) => !saved.some((s) => s.key === t.key) && f.fresh("vocab", t.key, undefined, 30));
  const picked: Term[] = [];
  for (const list of [review, fresh, extras, fallback]) for (const t of list) if (picked.length < want && !picked.some((p) => p.key === t.key)) picked.push(t);
  return { picked, review: review.map((t) => t.key) };
}

// ───────── "Which word fits?" ─────────

/**
 * Scenes that test using a word, not reciting it. Each was written for one defensible best answer among the
 * distractors it lists. A saved term without a written scene can still appear through its own example sentence
 * (with the term blanked), or a model-written scene that passed a blind second check (see plan.ts).
 */
export const SCENES: Record<string, { scene: string; near: string[] }[]> = {
  laconic: [{ scene: "Asked how the interview went, your friend texts back one word: “Fine.” Her reply was …", near: ["verbose", "candid"] }],
  candor: [{ scene: "Your lab partner admits the error was his before anyone asks. You appreciate his …", near: ["hubris", "nuance"] }],
  equanimity: [{ scene: "The fire alarm goes off mid-exam and the proctor calmly collects papers and leads everyone out. She shows …", near: ["trepidation", "zeal"] }],
  pragmatic: [{ scene: "The team skips the custom app and uses a shared spreadsheet because it works today. That choice is …", near: ["whimsical", "complacent"] }],
  ephemeral: [{ scene: "A sandcastle built at low tide is gone by dinner. It was …", near: ["ubiquitous", "innate"] }],
  meticulous: [{ scene: "Before submitting, she rechecks every citation against the original paper. Her work is …", near: ["impulsive", "apathetic"] }],
  ambivalent: [{ scene: "Part of you wants the internship in Seattle and part of you wants to stay near friends. You feel …", near: ["sanguine", "zealous"] }],
  ubiquitous: [{ scene: "Every coffee shop, gym and classroom on campus seems to have the same blue water bottle. It's …", near: ["ephemeral", "esoteric"] }],
  serendipity: [{ scene: "You miss your bus, wait at a different stop, and meet the professor who later hires you. That was …", near: ["hubris", "nostalgia"] }],
  procrastinate: [{ scene: "The essay is due at nine; at eight you are alphabetizing your spice rack. You …", near: ["mitigate", "vindicate"] }],
  mitigate: [{ scene: "Sandbags along the creek won't stop the storm, but they'll reduce the flooding. They …", near: ["obfuscate", "galvanize"] }],
  obfuscate: [{ scene: "The phone plan buries the activation fee on page nine in tiny gray text. The company tried to …", near: ["mitigate", "venerate"] }],
  catalyst: [{ scene: "One friend's 6 a.m. text, “gym?”, started your whole new routine. That text was a …", near: ["paradigm", "rapport"] }],
  rapport: [{ scene: "After three weeks of shared lab shifts, you and a stranger finish each other's jokes. You've built …", near: ["deference", "hubris"] }],
  hubris: [{ scene: "Sure he'd ace it, he skipped the review session and the practice exam. His downfall was …", near: ["candor", "fortitude"] }],
  tenacious: [{ scene: "The puppy refuses to let go of the rope no matter how far you drag it. It's …", near: ["lethargic", "reticent"] }],
  reticent: [{ scene: "Asked about her summer, the new transfer student just smiles and changes the subject. She's …", near: ["gregarious", "verbose"] }],
  gregarious: [{ scene: "Within ten minutes at the party, he knows everyone's name and their dog's. He's …", near: ["reticent", "laconic"] }],
  nuance: [{ scene: "“Fine” can mean fine, or not fine at all. The difference is in the …", near: ["paradigm", "impetus"] }],
  lucid: [{ scene: "The TA explains enzyme kinetics in two sentences and suddenly it all makes sense. The explanation was …", near: ["esoteric", "ambiguous"] }],
  complacent: [{ scene: "After two wins, the team stops running drills and loses to the worst team in the league. They got …", near: ["diligent", "tenacious"] }],
  momentum: [{ scene: "After finishing three easy tasks, the hard one doesn't feel so bad. You have …", near: ["nostalgia", "trepidation"] }],
  sesquipedalian: [{ scene: "Your cousin calls a nap “a period of voluntary somnolent repose.” His style is …", near: ["laconic", "candid"] }],
  "zeigarnik effect": [{ scene: "Hours after a game show cuts to commercial mid-question, the unanswered question is still stuck in your head. That's the …", near: ["placebo effect", "bystander effect"] }],
  "jevons paradox": [{ scene: "Cars get twice as fuel-efficient, driving gets cheaper, people drive far more, and total fuel use goes up. That's the …", near: ["sunk cost fallacy", "placebo effect"] }],
  "pygmalion effect": [{ scene: "A teacher is told a random group of students are “late bloomers,” treats them that way, and their scores rise. That's the …", near: ["bystander effect", "Dunning–Kruger effect"] }],
  "sunk cost fallacy": [{ scene: "The movie is awful, but you stay because the ticket cost $18. That's the …", near: ["Jevons paradox", "halo effect"] }],
  "halo effect": [{ scene: "Because the new hire is charming in the interview, everyone assumes his code must be great too. That's the …", near: ["sunk cost fallacy", "placebo effect"] }],
  "bystander effect": [{ scene: "Twenty people watch a bike get stolen and each assumes someone else will call. That's the …", near: ["halo effect", "Zeigarnik effect"] }],
  apathetic: [{ scene: "The election is tomorrow and your roommate says, “Whatever, doesn't matter to me.” He's …", near: ["zealous", "meticulous"] }],
  exteroception: [{ scene: "Hearing footsteps behind you on a dark path, as opposed to feeling your own heartbeat speed up. That's …", near: ["interoception", "proprioception"] }],
  interoception: [{ scene: "You notice your stomach tighten and your pulse rise before you even know why you're nervous. That's …", near: ["exteroception", "proprioception"] }],
  proprioception: [{ scene: "With your eyes closed, you can still touch your nose with a fingertip. That sense is …", near: ["interoception", "exteroception"] }],
  equivocal: [{ scene: "“Will you come?” “I can say there's a chance I'll consider it.” That answer is …", near: ["candid", "lucid"] }],
  anecdotal: [{ scene: "Your friend says the supplement works because his uncle took it once and felt great. His evidence is …", near: ["empirical", "conclusive"] }],
  koan: [{ scene: "A teacher asks, “What is the sound of one hand clapping?”, not expecting a logical answer. That question is a …", near: ["mantra", "parable"] }],
};

const LETTERS = ["A", "B", "C"];

/** Build one scene for a term, or null if we have no defensible scene. `others` supplies distractors. */
export function sceneFor(t: Term, others: Term[], rnd: () => number, avoidScene: Set<string>): (WordFitScene & { sceneId: string }) | null {
  const bank = SCENES[t.key]?.filter((s) => !avoidScene.has(`${t.key}#${s.scene.slice(0, 24)}`));
  let scene: string | null = null;
  let distractors: string[] = [];
  let sceneId = "";
  if (bank?.length) {
    const s = bank[Math.floor(rnd() * bank.length)]!;
    scene = s.scene;
    sceneId = `${t.key}#${s.scene.slice(0, 24)}`;
    const savedNear = others.filter((o) => o.key !== t.key && (o.term.includes(" ") === t.term.includes(" "))).map((o) => o.term);
    distractors = [...s.near.filter((n) => termKey(n) !== t.key)];
    // Prefer the reader's own related terms as distractors when they're the same shape (phrase vs word).
    for (const n of savedNear.sort(() => rnd() - 0.5)) if (distractors.length < 4 && !distractors.some((d) => termKey(d) === termKey(n))) distractors.unshift(n);
    distractors = distractors.slice(0, 2);
  } else if (t.example && new RegExp(`\\b${escapeRe(t.term)}\\b`, "i").test(t.example)) {
    scene = `${t.example.replace(new RegExp(`\\b${escapeRe(t.term)}\\b`, "i"), "_____")} Which fits the blank?`;
    sceneId = `${t.key}#example`;
    distractors = others.filter((o) => o.key !== t.key && o.term.includes(" ") === t.term.includes(" ")).sort(() => rnd() - 0.5).slice(0, 2).map((o) => o.term);
  }
  if (!scene || distractors.length < 2) return null;
  const answer = Math.floor(rnd() * 3);
  const choices = [...distractors];
  choices.splice(answer, 0, t.term);
  return { scene, choices: choices.map((c) => c[0]!.toUpperCase() + c.slice(1)), answer, why: t.definition ? shortWhy(t.definition) : "", term: t.term, sceneId };
}

/** A plain "which word means…" scene, for a review word whose written scenes were all printed recently. */
export function definitionScene(t: Term, others: Term[], rnd: () => number): (WordFitScene & { sceneId: string }) | null {
  if (!t.definition) return null;
  const distractors = others.filter((o) => o.key !== t.key && o.term.includes(" ") === t.term.includes(" ")).sort(() => rnd() - 0.5).slice(0, 2).map((o) => o.term);
  if (distractors.length < 2) return null;
  const answer = Math.floor(rnd() * 3);
  const choices = [...distractors];
  choices.splice(answer, 0, t.term);
  return { scene: `Which word means “${t.definition.replace(/\.$/, "").toLowerCase()}”?`, choices: choices.map((c) => c[0]!.toUpperCase() + c.slice(1)), answer, why: "", term: t.term, sceneId: `${t.key}#def` };
}

function shortWhy(def: string): string {
  const s = def.replace(/\.$/, "");
  return s.length > 60 ? `${s.slice(0, 57).replace(/\s+\S*$/, "")}…` : s;
}

function escapeRe(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export function letter(i: number): string {
  return LETTERS[i]!;
}
