// A simulated run of consecutive Dodo Daily issues from fictional fixtures, delivered to a fake destination so the
// freshness ledger, quiz history and club cooldown advance exactly as they would in the bot. Used by the sample
// script (two preview PDFs + a 14-day editorial log) and by the tests. Nothing here touches Discord or the network.
import { DatabaseSync } from "node:sqlite";
import { addDays } from "../life/schedule.js";
import { daysBetween } from "./dates.js";
import { WINDOWS } from "./freshness.js";
import { RULES } from "./games/conversions.js";
import { fitIssue, paperPages } from "./layout/pages.js";
import { planIssue } from "./plan.js";
import { fixtureInputs, GUILD, READER, type FixtureOptions } from "./sample-fixtures.js";
import { PaperStore } from "./store.js";
import type { Issue } from "./types.js";
import { termKey } from "./vocab.js";
import { verifyHunt } from "./wordhunt.js";

export interface SimDay {
  issue: Issue;
  /** Saved terms marked "wrong" after this issue (to exercise spaced review). */
  missed: string[];
  /** Review terms that were due on this day, and whether each made it into the issue. */
  dueReview: { key: string; printed: boolean }[];
  delivered: boolean;
}

/** Run `days` consecutive issues starting at `start`, delivering each once through a simulated DM. */
export function simulateRun(start: string, days: number, extra: Partial<FixtureOptions> = {}): { days: SimDay[]; store: PaperStore } {
  const store = new PaperStore(new DatabaseSync(":memory:"));
  const out: SimDay[] = [];
  for (let i = 0; i < days; i++) {
    const planDate = addDays(start, i);
    const ledger = store.ledger(GUILD, READER, addDays(planDate, -90), planDate);
    const quizHistory = store.quizHistory(GUILD, READER);
    const { inputs } = fixtureInputs({ planDate, ledger, quizHistory, ...extra });
    const issue = fitIssue(planIssue(inputs));
    const savedKeys = new Set(inputs.vocab.filter((v) => v.saved).map((v) => v.key));
    // Which review words were due today, and did the issue print them?
    const printedTerms = new Set([...issue.discover.hunt.entries.map((e) => termKey(e.term)), ...issue.scratch.wordFit.scenes.map((s) => termKey(s.term))]);
    const dueReview = [...new Set(quizHistory.filter((q) => q.result === "wrong").map((q) => q.term_key))]
      .filter((k) => isDue(quizHistory, k, planDate))
      .map((key) => ({ key, printed: printedTerms.has(key) }));
    // Snapshot, simulated delivery, then the one-time ledger commit, as the bot does it.
    store.saveIssue(GUILD, READER, issue, false);
    store.recordDelivery(issue.issueId, "dm", "sent", `sim-${planDate}`);
    const delivered = store.commitDelivered(GUILD, READER, issue);
    // A second delivery attempt (a restart, a duplicate job) must not advance the ledger again.
    if (store.commitDelivered(GUILD, READER, issue)) throw new Error("ledger advanced twice");
    for (const t of printedTerms) store.recordQuiz(GUILD, READER, t, planDate, "printed");
    // Every third day the reader gets the first saved word-fit answer wrong.
    const missed: string[] = [];
    const firstSaved = issue.scratch.wordFit.scenes.map((s) => termKey(s.term)).find((k) => savedKeys.has(k));
    if (i % 3 === 0 && firstSaved) {
      store.recordQuiz(GUILD, READER, firstSaved, planDate, "wrong");
      missed.push(firstSaved);
    }
    out.push({ issue, missed, dueReview, delivered });
  }
  return { days: out, store };
}

function isDue(history: { term_key: string; plan_date: string; result: string }[], key: string, planDate: string): boolean {
  const misses = history.filter((h) => h.term_key === key && h.result === "wrong").map((h) => h.plan_date).sort();
  const last = misses.at(-1);
  if (!last) return false;
  return [1, 3, 7, 14].includes(daysBetween(last, planDate));
}

export interface Check {
  name: string;
  pass: boolean;
  detail: string;
}

const FORBIDDEN = [/repeat defend gameplan/i];

/** Programmatic editorial checks over a run (the spec's freshness, variety, delivery and integrity rules). */
export function checkRun(days: SimDay[]): Check[] {
  const checks: Check[] = [];
  const add = (name: string, pass: boolean, detail: string) => checks.push({ name, pass, detail });
  const issues = days.map((d) => d.issue);
  const rows = issues.flatMap((is) => is.ledger.map((l) => ({ ...l, plan_date: is.planDate })));
  const repeats = (kind: string, window: number) => {
    const bad: string[] = [];
    const seen = new Map<string, string>();
    for (const r of rows.filter((x) => x.kind === kind)) {
      const prev = seen.get(r.key);
      if (prev && prev !== r.plan_date && daysBetween(prev, r.plan_date) <= window) bad.push(`${r.key} (${prev} → ${r.plan_date})`);
      seen.set(r.key, r.plan_date);
    }
    return bad;
  };

  const pages = issues.map((is) => paperPages(is).length);
  add("Every issue is exactly four pages", pages.every((n) => n === 4), pages.join(", "));
  const s = repeats("story", WINDOWS.story);
  add("No story repeats within 30 days", s.length === 0, s.join("; ") || `${new Set(rows.filter((r) => r.kind === "story").map((r) => r.key)).size} different stories`);
  const q = repeats("quote", WINDOWS.quote);
  add("No quote repeats within 60 days", q.length === 0, q.join("; ") || `${rows.filter((r) => r.kind === "quote").length} quotes printed`);
  const food = repeats("food", WINDOWS.food);
  add("No macro food repeats within 14 days", food.length === 0, food.join("; ") || `${rows.filter((r) => r.kind === "food").length} foods across ${rows.filter((r) => r.kind === "game" && r.key === "macros").length} macro games`);
  const games = issues.map((is) => is.scratch.main.type);
  const adj = games.map((g, i) => (i > 0 && games[i - 1] === g ? `${issues[i]!.planDate} ${g}` : "")).filter(Boolean);
  add("Main game never repeats on consecutive days", adj.length === 0, adj.join("; ") || games.join(" · "));
  const weeks = windows(issues.length, 7);
  const gameVariety = weeks.map(([a, b]) => new Set(games.slice(a, b)).size);
  add("At least 5 game types in every 7-day window", gameVariety.every((n) => n >= 5), gameVariety.join(", "));
  const macrosWeek = weeks.map(([a, b]) => games.slice(a, b).filter((g) => g === "macros").length);
  add("Macros about twice a week (1–3 per 7 days)", macrosWeek.every((n) => n >= 1 && n <= 3), macrosWeek.join(", "));
  const leads = issues.map((is) => is.news.lead.subject);
  const subjVariety = weeks.map(([a, b]) => new Set(leads.slice(a, b)).size);
  add("At least 4 lead subjects in every 7-day window", subjVariety.every((n) => n >= 4), subjVariety.join(", "));
  const sameDay = issues.filter((is) => is.news.lead.subject === is.discover.story.subject).map((is) => is.planDate);
  add("Pages 2 and 3 never share a subject", sameDay.length === 0, sameDay.join(", ") || "ok");
  const club = rows.filter((r) => r.kind === "club").map((r) => r.plan_date);
  const clubGaps = club.slice(1).map((d, i) => daysBetween(club[i]!, d));
  add("CSUCI club idea at most once every 14 days", clubGaps.every((g) => g >= 14), club.length ? `printed on ${club.join(", ")}` : "never printed");
  const modes = issues.map((is) => is.discover.hunt.mode);
  const modeAdj = modes.filter((m, i) => i > 0 && modes[i - 1] === m).length;
  add("Word hunt mode changes every day", modeAdj === 0, modes.join(" · "));
  const huntProblems = issues.flatMap((is) => verifyHunt(is.discover.hunt).map((p) => `${is.planDate}: ${p}`));
  add("Every word hunt verified by the independent solver", huntProblems.length === 0, huntProblems.join("; ") || `${issues.length} grids, each word found exactly once`);
  const huntSizes = issues.map((is) => is.discover.hunt.entries.length);
  add("Word hunts have 10–12 words", huntSizes.every((n) => n >= 10 && n <= 12), huntSizes.join(", "));
  const kindOf = new Map(RULES.map((r) => [r.id, r.kind]));
  const conv = issues.map((is) => new Set(is.ledger.filter((l) => l.kind === "conversion").map((l) => kindOf.get(l.key))).size);
  add("Conversions: four rows, at least three kinds", issues.every((is) => is.scratch.conversions.rows.length === 4) && conv.every((n) => n >= 3), conv.join(", "));
  const goals = issues.map((is) => is.planner.goals.length);
  add("Exactly three goals on every planner", goals.every((n) => n === 3), goals.join(", "));
  const scenes = issues.map((is) => is.scratch.wordFit.scenes.length);
  add("“Which word fits?” has 2–4 scenes", scenes.every((n) => n >= 2 && n <= 4), scenes.join(", "));
  const due = days.flatMap((d) => d.dueReview.map((r) => ({ ...r, day: d.issue.planDate })));
  const missedReview = due.filter((r) => !r.printed);
  add("Missed words come back on their 1/3/7/14-day review", missedReview.length === 0, due.length ? `${due.length} reviews due, ${due.length - missedReview.length} printed${missedReview.length ? `; missing ${missedReview.map((r) => `${r.key} on ${r.day}`).join(", ")}` : ""}` : "none due");
  const text = JSON.stringify(issues.map((is) => [is.news, is.discover.story, is.scratch]));
  const bad = FORBIDDEN.filter((re) => re.test(text)).map(String);
  add("Never prints “Repeat Defend Gameplan” or other blocked text", bad.length === 0, bad.join(", ") || "ok");
  const tasks = issues.map((is) => is.planner.tasks.filter((t) => t.text).length);
  add("At most a few prefilled to-dos (≤ 4)", tasks.every((n) => n <= 4), tasks.join(", "));
  add("Each issue delivered once; repeat commits refused", days.every((d) => d.delivered), `${days.filter((d) => d.delivered).length}/${days.length}`);
  return checks;
}

function windows(n: number, size: number): [number, number][] {
  if (n < size) return [[0, n]];
  return Array.from({ length: n - size + 1 }, (_, i) => [i, i + size] as [number, number]);
}
