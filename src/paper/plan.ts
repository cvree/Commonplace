// Issue planning: rank candidates, pick what fills each page, check the games, and build the answer key. Pure and
// deterministic: the same inputs and ledger give the same issue (the shuffle is keyed by guild, recipient, plan
// date, edition version and content history). Layout happens later, from the typed Issue this returns.
import { seeded } from "../puzzles.js";
import { addDays } from "../life/schedule.js";
import { apDate, dateLine, daysBetween, weekdayName } from "./dates.js";
import { clubIdea, laterThisWeek, pickListings, type EventCandidate } from "./events.js";
import { Freshness, pickGameType } from "./freshness.js";
import { comingUp, openTasks, scheduleRows, type Commitment } from "./commitments.js";
import { allItems, plannerGoals, rankGoals, type GoalSheet } from "./goals.js";
import { makeConversions } from "./games/conversions.js";
import { makeGrammar } from "./games/grammar.js";
import { makeMainGame } from "./games/main.js";
import { makeMath } from "./games/math.js";
import { pickQuote, type QuoteSource } from "./quotes.js";
import { RESERVE } from "./stories.js";
import type { LedgerRow } from "./store.js";
import type { IssueDates } from "./dates.js";
import { EDITION_VERSION, type Evidence, type FoldAnswer, type Forecast, type HuntMode, type Issue, type LedgerItem, type Story, type Subject, type WordFitScene, type WordHuntEntry } from "./types.js";
import { definitionScene, huntToken, letter, pickTerms, sceneFor, SCENES, termKey, type QuizRecord, type Term } from "./vocab.js";
import { makeHunt } from "./wordhunt.js";

export interface SavedSignal {
  text: string;
  messageId: string;
  channelId: string;
  role: string;
  createdAt: number;
}

export interface PaperInputs {
  guildId: string;
  userId: string;
  dates: IssueDates;
  place: string;
  forecast: Forecast[];
  goals: { current: GoalSheet | null; previous: GoalSheet | null; messageId?: string | null; channelId?: string | null };
  commitments: Commitment[];
  habitSummary: { done: number; total: number; day: string } | null;
  /** An older save worth rediscovering (title only; the planner prints it in quotes). */
  rediscovered: { title: string; messageId: string; channelId: string; createdAt: number } | null;
  /** Sunday only: one verified weekly trend, or null to print the reflection prompt. */
  weekTrend: string | null;
  vocab: Term[];
  quizHistory: QuizRecord[];
  quotes: QuoteSource[];
  /** A verified current story (news.ts), or null. */
  news: Story | null;
  /** Saves from interest channels (science, videos, AI school, tastes): their text is used locally for ranking. */
  signals: SavedSignal[];
  events: EventCandidate[];
  club: { daysSinceLast: number | null; usedIds: string[]; enabled: boolean };
  ledger: LedgerRow[];
  feedback: { item: string; value: string }[];
  sampleNote?: string;
}

// Subject words used to match goals and saves to stories.
const SUBJECT_WORDS: Record<Subject, string[]> = {
  marine: ["ocean", "marine", "fish", "octopus", "whale", "kelp", "sea", "coast", "tide"],
  biotech: ["biotech", "gene", "dna", "protein", "cell", "lab", "crispr", "research", "biolog"],
  health: ["health", "sleep", "skin", "body"],
  wildlife: ["wildlife", "animal", "bird", "seal", "fox", "nature"],
  behavior: ["psycholog", "behavior", "habit", "effect", "bias", "room", "confiden", "memory", "motivation"],
  technology: ["tech", "device", "product", "headphone", "engineer"],
  music: ["music", "song", "band", "concert"],
  history: ["history", "1800", "war", "army"],
  language: ["word", "vocab", "language", "etymolog"],
  fitness: ["gym", "workout", "run", "lift", "effort", "fitness"],
  food: ["food", "cook", "recipe", "taste", "macro"],
  ai: ["ai", "model", "neural", "machine learning", "llm"],
  making: ["make", "build", "3d", "print", "diy", "fabricat", "prototype", "physical"],
  space: ["space", "moon", "planet", "star", "nasa"],
  earth: ["weather", "wind", "fire", "earthquake", "climate"],
  world: [],
  local: [],
};

function subjectScore(s: Story, texts: string[]): { score: number; hits: string[] } {
  const words = SUBJECT_WORDS[s.subject] ?? [];
  const storyWords = `${s.headline} ${s.dek ?? ""} ${s.id.replace(/-/g, " ")}`.toLowerCase();
  const hits: string[] = [];
  for (const t of texts) {
    const lower = t.toLowerCase();
    if (words.some((w) => new RegExp(`\\b${w}`).test(lower))) hits.push(t);
    else if (lower.split(/\W+/).filter((w) => w.length >= 6).some((w) => storyWords.includes(w))) hits.push(t);
  }
  return { score: Math.min(2, hits.length * 0.7), hits };
}

/** Hidden messages for the word hunt, keyed by the page-3 story so the hint always matches what's printed. */
const HUNT_MESSAGES: Record<string, { word: string; hint: string }[]> = {
  default: [
    { word: "CURIOUS", hint: "How Dodo hopes you wake up." },
    { word: "PENCIL", hint: "You're probably holding one." },
    { word: "SUNRISE", hint: "It happened before you read this." },
  ],
  "octopus-taste-touch": [{ word: "SUCKER", hint: "What an octopus tastes with." }],
  "elephant-seal-sleep": [{ word: "BLUBBER", hint: "What keeps an elephant seal warm." }],
  "ikea-effect": [{ word: "EFFORT", hint: "What makes a thing feel like yours." }],
  "gfp-jellyfish": [{ word: "GLOW", hint: "What GFP does under blue light." }],
  "moon-one-face": [{ word: "MARIA", hint: "The dark patches on the Moon." }],
  earworms: [{ word: "CHORUS", hint: "The part that gets stuck." }],
  "ok-origin": [{ word: "OKAY", hint: "The word with a joke inside." }],
  "santa-ana-heat": [{ word: "GUSTY", hint: "Santa Ana days are." }],
  "print-layers": [{ word: "NOZZLE", hint: "Where the hot plastic comes out." }],
  "runners-high": [{ word: "STRIDE", hint: "One step of a run." }],
  "cilantro-soap": [{ word: "SOAPY", hint: "How cilantro tastes to some people." }],
  "adversarial-patch": [{ word: "PIXEL", hint: "What the patch changed." }],
  grunion: [{ word: "TIDAL", hint: "Grunion live by it." }],
  "forgetting-curve": [{ word: "REVIEW", hint: "What flattens the curve." }],
  "camel-corps": [{ word: "DESERT", hint: "Where the camels were sent." }],
  "noise-canceling": [{ word: "QUIET", hint: "What two opposite waves make." }],
  "western-monarchs": [{ word: "GROVE", hint: "Where monarchs spend the winter." }],
  "tardigrades-space": [{ word: "MOSS", hint: "Where water bears often live." }],
  "waggle-dance": [{ word: "HIVE", hint: "Where the dance happens." }],
  "mpemba-effect": [{ word: "FREEZE", hint: "What the hot mix did first." }],
  "open-label-placebo": [{ word: "SUGAR", hint: "What the honest pills were like." }],
  "golden-record": [{ word: "VOYAGER", hint: "The probes that carry the record." }],
  "seed-vault": [{ word: "ARCTIC", hint: "Where the backup seeds are kept." }],
  bristlecone: [{ word: "RINGS", hint: "How a tree's age is counted." }],
  "sourdough-microbes": [{ word: "YEAST", hint: "It makes the dough rise." }],
  "taxi-hippocampus": [{ word: "ROUTES", hint: "What cab drivers memorize." }],
  "kelp-urchins": [{ word: "URCHIN", hint: "It mowed down the kelp." }],
  "tetris-dreams": [{ word: "BLOCKS", hint: "What sleepers saw falling." }],
  "chili-birds": [{ word: "SEEDS", hint: "What birds carry away whole." }],
  "alphazero-chess": [{ word: "PAWNS", hint: "It pushed these boldly." }],
  "island-fox": [{ word: "ISLAND", hint: "The fox lives only on one." }],
  "mere-exposure": [{ word: "FAMILIAR", hint: "What starts to feel likable." }],
};

/** Ambitious new terms drawn from the day's stories, for the hunt and the fit game. */
const STORY_TERMS: Record<string, Term[]> = {
  "octopus-taste-touch": [{ key: "chemotactile", term: "Chemotactile", definition: "Sensing chemicals by touch", saved: false }, { key: "receptor", term: "Receptor", definition: "A molecule that responds to a specific signal", saved: false }],
  "elephant-seal-sleep": [{ key: "unihemispheric", term: "Unihemispheric", definition: "Involving one half of the brain", saved: false }],
  "ikea-effect": [{ key: "ikea effect", term: "IKEA effect", definition: "Valuing things more because you built them", saved: false }],
  "gfp-jellyfish": [{ key: "fluorescence", term: "Fluorescence", definition: "Giving off light after absorbing light", saved: false }],
  "runners-high": [{ key: "endocannabinoid", term: "Endocannabinoid", definition: "A cannabis-like molecule the body makes itself", saved: false }],
  "moon-one-face": [{ key: "libration", term: "Libration", definition: "The Moon's apparent wobble", saved: false }],
  "earworms": [{ key: "earworm", term: "Earworm", definition: "A tune that replays in your head", saved: false }],
  "ok-origin": [{ key: "etymology", term: "Etymology", definition: "The history of a word", saved: false }],
  "cilantro-soap": [{ key: "aldehyde", term: "Aldehyde", definition: "A class of molecules with a soapy smell", saved: false }],
  "adversarial-patch": [{ key: "adversarial", term: "Adversarial", definition: "Designed to fool a system", saved: false }],
  "print-layers": [{ key: "anisotropy", term: "Anisotropy", definition: "Being stronger in one direction than another", saved: false }],
  "santa-ana-heat": [{ key: "adiabatic", term: "Adiabatic", definition: "Changing temperature without heat added or removed", saved: false }],
  "forgetting-curve": [{ key: "spacing effect", term: "Spacing effect", definition: "Learning lasts longer when reviews are spread out", saved: false }],
  "western-monarchs": [{ key: "overwinter", term: "Overwinter", definition: "To spend the winter somewhere", saved: false }],
  "mere-exposure": [{ key: "mere exposure effect", term: "Mere exposure effect", definition: "Liking things more just from seeing them often", saved: false }],
  "tardigrades-space": [{ key: "cryptobiosis", term: "Cryptobiosis", definition: "A state where metabolism nearly stops", saved: false }],
  "waggle-dance": [{ key: "forager", term: "Forager", definition: "An animal that searches for food", saved: false }],
  "open-label-placebo": [{ key: "placebo", term: "Placebo", definition: "A treatment with no active ingredient", saved: false }],
  "seed-vault": [{ key: "genebank", term: "Genebank", definition: "A store of seeds or genetic material", saved: false }],
  bristlecone: [{ key: "dendrochronology", term: "Dendrochronology", definition: "Dating events with tree rings", saved: false }],
  "sourdough-microbes": [{ key: "microbiome", term: "Microbiome", definition: "The community of microbes living somewhere", saved: false }],
  "taxi-hippocampus": [{ key: "hippocampus", term: "Hippocampus", definition: "A brain region for memory and navigation", saved: false }],
  "kelp-urchins": [{ key: "keystone species", term: "Keystone species", definition: "One species an ecosystem depends on", saved: false }],
  "tetris-dreams": [{ key: "hypnagogic", term: "Hypnagogic", definition: "Happening as you fall asleep", saved: false }],
  "chili-birds": [{ key: "capsaicin", term: "Capsaicin", definition: "The molecule that makes chilies hot", saved: false }],
  "alphazero-chess": [{ key: "self play", term: "Self-play", definition: "Learning by playing against yourself", saved: false }],
  "island-fox": [{ key: "endemic", term: "Endemic", definition: "Found naturally in only one place", saved: false }],
};
const BIO_TERMS: Term[] = ["allele", "genome", "plasmid", "enzyme", "codon", "ribosome", "mitosis", "osmosis", "antibody", "isotope", "catalyst", "neuron", "synapse", "photon"].map((w) => ({ key: w, term: w[0]!.toUpperCase() + w.slice(1), saved: false }));

export function planIssue(inp: PaperInputs): Issue {
  const d = inp.dates;
  const seed = `${inp.guildId}:${inp.userId}:${d.planDate}:${EDITION_VERSION}:${inp.ledger.length}`;
  const rnd = seeded(seed);
  const f = new Freshness(inp.ledger, d.planDate);
  const evidence: Evidence[] = [];
  const ledger: LedgerItem[] = [];
  const privateKey: Issue["privateKey"] = [];
  const manifest: Issue["manifest"] = [];
  const fold: FoldAnswer[] = [];
  const less = new Set(inp.feedback.filter((x) => x.value === "less" || x.value === "knew" || x.value === "wrong" || x.value === "hide").map((x) => x.item));
  const more = new Set(inp.feedback.filter((x) => x.value === "more" || x.value === "useful").map((x) => x.item));

  // ── Stories: news (verified) + fresh reserve, ranked by goals, saves, novelty and diversity. ──
  const goalTexts = [...(inp.goals.current ? allItems(inp.goals.current).map((i) => i.text) : [])];
  const saveTexts = [...inp.signals.map((s) => s.text), ...inp.vocab.filter((v) => v.saved).map((v) => `${v.term} ${v.definition ?? ""}`)];
  const recentSubjects = new Set(f.recent("subject", 6).map((r) => r.key));
  const yesterdaySubjects = new Set(f.yesterday("subject"));
  const yesterdayAngles = new Set(f.yesterday("angle"));
  const yesterdayFigures = new Set(f.yesterday("figure"));
  const allowed = RESERVE.filter((s) => !less.has(`story:${s.id}`) && !less.has(`subject:${s.subject}`));
  const freshPool = allowed.filter((s) => f.fresh("story", s.id, s.headline));
  // If a long stretch without news empties the fresh pool, reuse the stories printed longest ago (never yesterday's),
  // and say so in the private key, instead of failing to print.
  const reuse = freshPool.length >= 3 ? [] : allowed.filter((s) => !freshPool.includes(s) && (f.lastUsed("story", s.id) ?? 99) > 1).sort((a, b) => (f.lastUsed("story", b.id) ?? 99) - (f.lastUsed("story", a.id) ?? 99)).slice(0, 3 - freshPool.length);
  const candidates = [...freshPool, ...reuse];
  if (reuse.length) privateKey.push({ section: "Story reserve", lines: [`Fresh reserve ran low; reused the oldest: ${reuse.map((s) => s.id).join(", ")}.`] });
  const scored = candidates.map((s) => {
    const g = subjectScore(s, goalTexts);
    const sv = subjectScore(s, saveTexts);
    let score = rnd() * 0.8 + g.score + sv.score;
    const reasons: string[] = [];
    if (g.hits.length) reasons.push(`connects to your goal "${g.hits[0]!.slice(0, 40)}"`);
    if (sv.hits.length) reasons.push(`connects to something you saved`);
    if (g.hits.length && sv.hits.length) score += 0.6; // two independent personal signals
    if (more.has(`subject:${s.subject}`)) score += 0.5;
    if (s.qr?.url) score += 0.4; // a story you can follow up on beats one you can't
    if (recentSubjects.has(s.subject)) score -= 1.2;
    if (yesterdaySubjects.has(s.subject)) score -= 3;
    if (yesterdayAngles.has(s.angle)) score -= 0.4;
    if (s.figure?.kind === "drawing" && yesterdayFigures.has(s.figure.id)) score -= 2;
    // Surprise: something outside known interests keeps its chance.
    if (!g.hits.length && !sv.hits.length) score += rnd() * 0.9;
    const hit = sv.hits[0] ? inp.signals.find((x) => x.text === sv.hits[0]) : undefined;
    return { s, score, reasons, hit };
  });
  scored.sort((a, b) => b.score - a.score);
  const drawn = scored.find((x) => x.s.figure?.kind === "drawing");
  const p3 = drawn ?? scored[0]!;
  let p2Story: Story;
  let p2Reason: string[] = [];
  if (inp.news && !yesterdaySubjects.has(inp.news.subject) && f.fresh("story", inp.news.id, inp.news.headline)) {
    p2Story = inp.news;
    p2Reason = ["the day's most substantive news, checked against its sources"];
  } else {
    // Page 2's lead must be followable: a story with a source link. Unlinked pieces can still run as a second item.
    const alt = scored.find((x) => x !== p3 && x.s.subject !== p3.s.subject && x.s.qr) ?? scored.find((x) => x !== p3 && x.s.subject !== p3.s.subject) ?? scored.find((x) => x !== p3)!;
    p2Story = alt.s;
    p2Reason = alt.reasons;
    if (alt.hit) evidence.push({ ref: "story:p2", source: alt.hit.role, channelId: alt.hit.channelId, messageId: alt.hit.messageId, excerpt: alt.hit.text.slice(0, 120), reason: alt.reasons.join("; ") });
  }
  // The best story leads page 2 unless it's the illustrated one, which needs page 3's figure space.
  const p3Story = p3.s;
  // A short second piece for page 2, used only if the layout has room (fitIssue drops it otherwise).
  // Spend the reserve on a second piece only when news led page 2 or there's plenty left for the days ahead.
  const spendSecond = p2Story.freshness === "current" || freshPool.length >= 24;
  const secondPick = spendSecond ? scored.find((x) => x.s !== p3Story && x.s !== p2Story && x.s.subject !== p2Story.subject && x.s.subject !== p3Story.subject && freshPool.includes(x.s)) : undefined;
  const second = secondPick?.s;
  if (p3.hit) evidence.push({ ref: "story:p3", source: p3.hit.role, channelId: p3.hit.channelId, messageId: p3.hit.messageId, excerpt: p3.hit.text.slice(0, 120), reason: p3.reasons.join("; ") });
  evidence.push({ ref: "story:p2", source: p2Story.freshness === "current" ? "news" : "reserve", reason: p2Reason.join("; ") || "fresh topic for the week" });
  evidence.push({ ref: "story:p3", source: "reserve", reason: p3.reasons.join("; ") || "fresh topic, outside the usual mix" });
  if (second) ledger.push({ kind: "story", key: second.id, text: second.headline });
  for (const s of [p2Story, p3Story]) {
    ledger.push({ kind: "story", key: s.id, text: s.headline }, { kind: "subject", key: s.subject }, { kind: "angle", key: s.angle });
    if (s.figure?.kind === "drawing") ledger.push({ kind: "figure", key: s.figure.id });
    for (const src of s.sources) manifest.push({ item: `Story: ${s.headline}`, source: src.name, url: src.url, checked: src.date });
  }

  // ── Listings and the club idea. ──
  const interests = [...new Set(inp.signals.filter((s) => s.role === "tastes" || s.role === "science" || s.role === "videos").flatMap((s) => s.text.toLowerCase().split(/\W+/).filter((w) => w.length >= 5)))].slice(0, 40);
  const recentEvents = new Set(f.recent("event", 30).map((r) => r.key));
  const lp = pickListings(inp.events, d.planDate, d.timeZone, d.generatedAt, inp.commitments, interests, recentEvents, 2);
  for (const l of lp.listings) {
    ledger.push({ kind: "event", key: l.id, text: l.title });
    manifest.push({ item: `Listing: ${l.title}`, source: l.id.split(":")[0]!, url: l.url });
  }
  privateKey.push({ section: "Listings rejected", lines: lp.rejected.map((r) => `${r.id}: ${r.why}`) });
  const club = inp.club.enabled ? clubIdea(inp.club.daysSinceLast, new Set(inp.club.usedIds), Math.floor(rnd() * 1000)) : null;
  if (club) ledger.push({ kind: "club", key: club.id });

  // ── Planner. ──
  const issueThemes = [p2Story.subject, p3Story.subject].flatMap((s) => SUBJECT_WORDS[s] ?? []);
  const ranked = rankGoals(inp.goals.current, inp.goals.previous, d.planDate, f, issueThemes, seed);
  const goals = plannerGoals(ranked, seed);
  ranked.slice(0, 3).forEach((r, i) => {
    ledger.push({ kind: "goal", key: r.item.text.slice(0, 60), text: r.item.text });
    evidence.push({ ref: `goal:${i + 1}`, source: "goals", channelId: inp.goals.channelId ?? undefined, messageId: inp.goals.messageId ?? undefined, excerpt: r.item.text.slice(0, 120), reason: r.reasons.join("; ") || "from your monthly sheet" });
  });
  const steps = inp.goals.current && inp.goals.current.month === d.planDate.slice(0, 7) ? allItems(inp.goals.current).filter((i) => i.status === "active").flatMap((i) => (i.substeps.length ? i.substeps.map((s) => ({ text: s, due: i.due })) : [{ text: i.text, due: i.due }])) : [];
  const tasks = openTasks(inp.commitments, d.planDate, steps.filter((s) => s.due), 3);
  const schedule = scheduleRows(inp.commitments, d.planDate, d.timeZone, lp.optionalToday ? { title: `${lp.optionalToday.title} · optional`, start: lp.optionalToday.start } : null);
  const coming = comingUp(inp.commitments, d.planDate, d.timeZone, 3);
  for (const c of inp.commitments.filter((c) => c.day >= d.planDate)) evidence.push(c.evidence);
  let footer: Issue["planner"]["footer"];
  if (d.sunday) footer = { label: "Sunday rewind", parts: [inp.weekTrend ?? "One thing from this week worth doing again"] };
  else {
    const parts: string[] = [];
    if (inp.habitSummary && inp.habitSummary.total) parts.push(`${inp.habitSummary.done} of ${inp.habitSummary.total} habits logged ${weekdayName(inp.habitSummary.day).slice(0, 3)}.`);
    if (inp.rediscovered && f.fresh("story", `save:${inp.rediscovered.messageId}`, undefined, 60)) {
      parts.push(`One to revisit: “${inp.rediscovered.title.slice(0, 48)}”`);
      ledger.push({ kind: "story", key: `save:${inp.rediscovered.messageId}` });
      evidence.push({ ref: "footer:save", source: "saves", channelId: inp.rediscovered.channelId, messageId: inp.rediscovered.messageId, excerpt: inp.rediscovered.title.slice(0, 120), reason: `saved ${daysBetween(new Date(inp.rediscovered.createdAt).toISOString().slice(0, 10), d.planDate)} days ago and not seen since` });
    }
    footer = parts.length ? { label: `From ${apDate(d.activityDate)}`, parts } : undefined;
  }

  // ── Vocabulary: hunt + "Which word fits?" ──
  const saved = inp.vocab.filter((v) => v.saved);
  const storyTerms = [...(STORY_TERMS[p2Story.id] ?? []), ...(STORY_TERMS[p3Story.id] ?? [])];
  const { picked, review } = pickTerms(saved, [...storyTerms, ...BIO_TERMS.sort(() => rnd() - 0.5)], f, inp.quizHistory, seed, 18);
  const lastModes = new Set(f.yesterday("hunt-mode"));
  const preEntries = picked.filter((t) => t.definition && huntToken(t.term, 13) === t.term.toUpperCase().replace(/[^A-Z]/g, ""));
  // Definition-first needs 10+ fully hidden, defined words, and must not lock out a word that's due for review.
  const canDefine = preEntries.length >= 10 && review.every((k) => preEntries.some((t) => t.key === k));
  const modes: HuntMode[] = (["saved", "clues", "message", "definitions"] as HuntMode[]).filter((m) => !lastModes.has(m) && (m !== "definitions" || canDefine));
  const mode = modes[Math.floor(rnd() * modes.length)] ?? "clues";
  const size = 15;
  const entries: WordHuntEntry[] = [];
  for (const t of picked) {
    const tok = huntToken(t.term, mode === "message" ? 11 : 13);
    if (!tok || entries.some((e) => e.token === tok || e.token.includes(tok) || tok.includes(e.token))) continue;
    entries.push({ token: tok, term: t.term, clue: t.definition, saved: t.saved });
    if (entries.length >= 12) break;
  }
  const msgBank = HUNT_MESSAGES[p3Story.id] ?? HUNT_MESSAGES.default!;
  const msg = msgBank[Math.floor(rnd() * msgBank.length)]!;
  const withDefs = entries.filter((e) => e.clue);
  const questions = withDefs.slice(0, 3).map((e) => ({ q: e.clue!.replace(/\.$/, ""), a: e.term }));
  // Definition-first needs a definition for every word, and the whole term hidden (no partial phrases).
  const fullDefs = entries.filter((e) => e.clue && e.token === e.term.toUpperCase().replace(/[^A-Z]/g, ""));
  const useDefs = mode === "definitions" && fullDefs.length >= 10;
  const hunt = makeHunt({ mode: mode === "definitions" && !useDefs ? (["clues", "message", "saved"] as HuntMode[]).find((m) => !lastModes.has(m))! : mode, size, entries: useDefs ? fullDefs : entries, message: msg.word, messageHint: msg.hint, questions }, seed);
  ledger.push({ kind: "hunt-mode", key: hunt.mode });
  for (const e of hunt.entries) {
    ledger.push({ kind: "vocab", key: termKey(e.term) });
    const v = inp.vocab.find((x) => x.key === termKey(e.term));
    if (v?.messageId) evidence.push({ ref: `vocab:${v.key}`, source: "vocab", channelId: v.channelId, messageId: v.messageId, excerpt: v.term, reason: review.includes(v.key) ? "due for review after a miss" : "a word you saved" });
  }
  privateKey.push({ section: "Word hunt key (row, col from 1; direction)", lines: hunt.key.map((k) => `${k.token} (${hunt.entries.find((e) => e.token === k.token)?.term}): r${k.r + 1} c${k.c + 1} ${dirName(k.dr, k.dc)}`) });
  if (hunt.fallback) privateKey.push({ section: "Word hunt", lines: ["Used the known-good straight layout after 40 random attempts."] });

  // Which word fits: saved terms first, review terms with a new scene, then bank terms with written scenes.
  const recentScenes = new Set(f.recent("vocab", 60).map((r) => r.key).filter((k) => k.includes("#")));
  const fitPool: Term[] = [...inp.vocab.filter((v) => review.includes(v.key)), ...saved.filter((v) => !review.includes(v.key)).sort(() => rnd() - 0.5)];
  for (const k of Object.keys(SCENES).sort(() => rnd() - 0.5)) if (!fitPool.some((t) => t.key === k)) fitPool.push({ key: k, term: SCENES[k]![0]!.scene ? titleTerm(k) : k, saved: false });
  const scenes: (WordFitScene & { sceneId: string })[] = [];
  const usedAnswers: number[] = [];
  // Fresh scenes first; if the bank runs thin, scenes not printed in the last 5 days (seeing a word again is fine).
  const recent10 = new Set(f.recent("vocab", 5).map((r) => r.key).filter((k) => k.includes("#")));
  const reviewFirst = fitPool.filter((t) => review.includes(t.key));
  const passes = [...reviewFirst.map((t) => [t, recentScenes] as const), ...reviewFirst.map((t) => [t, recent10] as const), ...fitPool.map((t) => [t, recentScenes] as const), ...fitPool.map((t) => [t, recent10] as const)];
  for (const [t, avoid] of passes) {
    if (scenes.length >= 4) break;
    if (scenes.some((s) => termKey(s.term) === t.key)) continue;
    // Don't give away a "Can you name it?" answer on page 3 (review words are the exception: seeing them twice is the point).
    if (!review.includes(t.key) && questions.some((q) => termKey(q.a) === t.key)) continue;
    // A missed word due for review always comes back: a fresh scene, else a definition question, else the same scene again.
    const isReviewPass = avoid === recent10 && review.includes(t.key);
    const sc = sceneFor(t, saved, rnd, avoid) ?? (isReviewPass ? (definitionScene(t, saved, rnd) ?? sceneFor(t, saved, rnd, new Set())) : null);
    if (!sc) continue;
    // Vary the correct letter: no letter more than twice.
    if (usedAnswers.filter((a) => a === sc.answer).length >= 2) {
      const target = [0, 1, 2].find((i) => usedAnswers.filter((a) => a === i).length < 2)!;
      const [ans] = sc.choices.splice(sc.answer, 1);
      sc.choices.splice(target, 0, ans!);
      sc.answer = target;
    }
    usedAnswers.push(sc.answer);
    scenes.push(sc);
    ledger.push({ kind: "vocab", key: sc.sceneId });
  }

  // A scene's wrong choices must not be another scene's answer (it would give that one away).
  const answers = scenes.map((x) => termKey(x.term));
  const spare = [...saved.map((t) => t.term), ...Object.values(SCENES).flatMap((v) => v.flatMap((x) => x.near))];
  for (const sc of scenes) {
    sc.choices = sc.choices.map((c, i) => {
      if (i === sc.answer || !answers.includes(termKey(c)) || termKey(c) === termKey(sc.term)) return c;
      const phrase = sc.term.includes(" ");
      const alt = spare.find((x) => x.includes(" ") === phrase && !answers.includes(termKey(x)) && !sc.choices.some((y) => termKey(y) === termKey(x)));
      return alt ? alt[0]!.toUpperCase() + alt.slice(1) : c;
    });
  }

  // ── Page 4 small games. ──
  const conv = makeConversions(seed, new Set(f.recent("conversion", 30).map((r) => r.key)));
  conv.ruleIds.forEach((id) => ledger.push({ kind: "conversion", key: id }));
  const math = makeMath(seed, new Set(f.recent("math", 6).map((r) => r.key)));
  ledger.push({ kind: "math", key: math.kind, text: math.question });
  const gram = makeGrammar(seed, new Set(f.recent("grammar", 30).map((r) => r.text ?? "")));
  ledger.push({ kind: "grammar", key: gram.adjective, text: gram.sentence });
  const types = pickGameType(f, seed);
  let main = null;
  for (const t of types) {
    main = makeMainGame(t, seed, f);
    if (main) break;
  }
  if (!main) throw new Error("no main game could be built");
  ledger.push({ kind: "game", key: main.game.type }, ...main.keys.map((k) => ({ kind: k.kind, key: k.key })));
  privateKey.push({ section: `Main game check (${main.game.type})`, lines: main.check });
  for (const s of main.game.sources ?? []) manifest.push({ item: "Guess the macros", source: s });

  // ── Quote: only a complete, real saved quote; otherwise nothing. ──
  const recentQuotes = new Set(f.recent("quote", 60).map((r) => r.key));
  const quote = pickQuote(inp.quotes, recentQuotes, Math.floor(rnd() * 1000));
  if (quote) {
    ledger.push({ kind: "quote", key: quote.id, text: quote.text });
    evidence.push({ ref: "quote", source: "quotes", channelId: quote.channelId, messageId: quote.id, excerpt: quote.text.slice(0, 120), reason: "a complete quote you saved" });
  }

  // ── The fold: every answer, away from its question. ──
  if (p2Story.aside?.answer) fold.push({ label: "Page 2", text: p2Story.aside.answer });
  if (p3Story.aside?.answer) fold.push({ label: "Page 3", text: p3Story.aside.answer });
  const huntBits: string[] = [];
  if (hunt.questions.length && hunt.mode !== "definitions") huntBits.push(hunt.questions.map((q, i) => `${i + 1} ${q.a}`).join(" · "));
  if (hunt.mode === "message" && hunt.message) huntBits.push(`Hidden word ${hunt.message}`);
  if (hunt.mode === "definitions") huntBits.push(hunt.entries.filter((e) => e.clue).map((e, i) => `${i + 1} ${e.term}`).join(" · "));
  if (hunt.mode === "clues") huntBits.push(hunt.entries.filter((e) => e.clue).slice(0, 4).map((e) => `${e.term}: ${e.clue!.toLowerCase()}`).join(" · "));
  if (huntBits.length) fold.push({ label: "Word hunt", text: huntBits.join(". ") });
  fold.push({ label: main.game.title, text: main.game.answer + (main.game.explain ? ` ${main.game.explain}` : "") });
  fold.push({ label: "Conversions", text: conv.rows.map((r) => r.answer).join(" · ") });
  fold.push({ label: math.title.replace(/\?$/, ""), text: math.answer });
  fold.push({ label: "Grammar", text: gram.key });
  fold.push({ label: "Which word fits", text: wordFitKey(scenes) });

  const issueId = `${inp.guildId}:${inp.userId}:${d.planDate}:${EDITION_VERSION}`;
  manifest.push({ item: "Forecast", source: inp.forecast.length ? "National Weather Service (api.weather.gov)" : "none (unavailable or stale)" });
  return {
    version: EDITION_VERSION,
    issueId,
    planDate: d.planDate,
    activityDate: d.activityDate,
    generatedAt: d.generatedAt,
    cutoff: d.cutoff,
    timeZone: d.timeZone,
    sunday: d.sunday,
    planner: { weekday: weekdayName(d.planDate), dateLine: dateLine(d.planDate), place: inp.place, forecast: inp.forecast, goals, tasks, schedule, coming, footer },
    news: { lead: p2Story, listings: [...lp.listings].sort((a, b) => a.start - b.start), brief: club ? { line: `${club.title}. ${club.text}` } : undefined, second, later: laterThisWeek(inp.events, d.planDate, d.timeZone, new Set(lp.listings.map((l) => l.id)), interests) },
    discover: { story: p3Story, hunt: { mode: hunt.mode, size: hunt.size, grid: hunt.grid, entries: hunt.entries, message: hunt.message, messageHint: hunt.messageHint, key: hunt.key, questions: hunt.questions, ...(hunt.mode === "message" ? { circled: hunt.circled } : {}) } },
    scratch: {
      title: `THE ${weekdayName(d.planDate).toUpperCase()} SCRATCHPAD`,
      main: main.game,
      conversions: { title: conversionTitle(conv.rows.map((r) => r.unit)), note: conv.note, rows: conv.rows },
      math: { title: math.title, question: math.question, blanks: math.blanks, answer: math.answer },
      grammar: { title: gram.title, sentence: gram.sentence, adjective: gram.adjective, adverb: gram.adverb, devices: gram.devices, lines: gram.lines },
      wordFit: { title: "Which word fits?", scenes },
      quote: quote ? { text: quote.text, by: quote.by } : undefined,
    },
    fold,
    evidence,
    privateKey,
    manifest,
    ledger,
    sampleNote: inp.sampleNote,
  };
}

/** Club-idea cooldown state from the ledger: days since the last idea ran, and every idea used so far. */
export function clubState(ledger: LedgerRow[], planDate: string): { daysSinceLast: number | null; usedIds: string[] } {
  const rows = ledger.filter((r) => r.kind === "club" && r.plan_date < planDate);
  if (!rows.length) return { daysSinceLast: null, usedIds: [] };
  const last = rows.map((r) => r.plan_date).sort().at(-1)!;
  return { daysSinceLast: daysBetween(last, planDate), usedIds: [...new Set(rows.map((r) => r.key))] };
}

export function wordFitKey(scenes: WordFitScene[]): string {
  return scenes.map((s, i) => `${i + 1} ${letter(s.answer)}${s.why ? ` ${s.why.toLowerCase()}` : ""}`).join(". ");
}

function titleTerm(k: string): string {
  return k.replace(/\b([a-z])/g, (m) => m.toUpperCase()).replace(/ (Effect|Paradox|Fallacy)$/, (m) => m.toLowerCase()).replace(/^Dunning/, "Dunning");
}

function dirName(dr: number, dc: number): string {
  return ({ "0,1": "→", "1,0": "↓", "1,1": "↘", "-1,1": "↗", "0,-1": "←", "-1,0": "↑", "-1,-1": "↖", "1,-1": "↙" } as Record<string, string>)[`${dr},${dc}`] ?? "?";
}

function conversionTitle(units: string[]): string {
  const u = units.join(" ");
  if (/cups|tbsp|tsp|fl oz/.test(u)) return "Kitchen math";
  if (/km|miles/.test(u)) return "How far is that?";
  if (/°/.test(u)) return "Hot or not?";
  return "Convert it";
}

/** The next day's plan date (for tests and the 14-day report). */
export const nextPlanDate = (d: string) => addDays(d, 1);
