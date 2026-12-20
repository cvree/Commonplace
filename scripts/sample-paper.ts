// Dodo Daily preview: simulates 14 consecutive issues from fictional fixtures (simulated delivery, real ledger),
// writes the first two (Sunday → Monday) as four-page PDFs with page PNGs, a private answer key + source manifest,
// and a 14-day editorial log with programmatic checks. Nothing is sent anywhere.
//
//   npx tsx scripts/sample-paper.ts [out dir] [--start 2026-12-27] [--days 14] [--reference-text file.txt]
//
// --reference-text: optional plain text of private reference editions; the report checks that no 8-word run of
// it appears in the generated issues (so samples are never copied from references). The file is only read.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { dateLine, weekdayName } from "../src/paper/dates.js";
import { paperPages } from "../src/paper/layout/pages.js";
import { grayPng, paperPdf, renderGray } from "../src/paper/pdf.js";
import { checkRun, simulateRun, type Check } from "../src/paper/simulate.js";
import type { Issue } from "../src/paper/types.js";

const args = process.argv.slice(2);
const flag = (name: string) => {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : undefined;
};
const out = args[0] && !args[0].startsWith("--") ? args[0] : "dodo-daily-samples";
const start = flag("--start") ?? "2026-12-27";
const days = Number(flag("--days") ?? 14);
const refPath = flag("--reference-text");
mkdirSync(join(out, "png"), { recursive: true });

const run = simulateRun(start, days);
const checks = checkRun(run.days);
if (refPath) checks.push(referenceCheck(run.days.map((d) => d.issue), readFileSync(refPath, "utf8")));

// Two consecutive full previews.
const previews = run.days.slice(0, 2);
for (const d of previews) {
  const is = d.issue;
  const name = `dodo-daily-${is.planDate}-${weekdayName(is.planDate).toLowerCase()}`;
  const svgs = paperPages(is);
  const { pdf, pages } = await paperPdf(svgs, `Dodo Daily · ${dateLine(is.planDate)}`);
  if (pages !== 4) throw new Error("not four pages");
  writeFileSync(join(out, `${name}.pdf`), pdf);
  for (let i = 0; i < 4; i++) {
    const r = await renderGray(svgs[i]!, 150);
    writeFileSync(join(out, "png", `${name}-p${i + 1}.png`), grayPng(r.width, r.height, r.gray));
  }
  console.log(`wrote ${name}.pdf`);
}
writeFileSync(join(out, "answer-key-and-sources.md"), answerKey(previews.map((d) => d.issue)));
writeFileSync(join(out, "14-day-variation-report.md"), report(run.days.map((d) => d), checks));
const failed = checks.filter((c) => !c.pass);
console.log(`${checks.length - failed.length}/${checks.length} checks passed`);
for (const c of failed) console.log(`FAIL ${c.name}: ${c.detail}`);
process.exitCode = failed.length ? 1 : 0;

function answerKey(issues: Issue[]): string {
  const o: string[] = ["# Dodo Daily sample issues: private answer key and source manifest", "", "Built from fictional fixture data. Keep this file private; it holds every answer.", ""];
  for (const is of issues) {
    o.push(`## ${dateLine(is.planDate)}`, "", `Issue ${is.issueId} · plan date ${is.planDate} · activity date ${is.activityDate} · generated ${new Date(is.generatedAt).toISOString()} · cutoff ${new Date(is.cutoff).toISOString()}`, "");
    o.push("### Printed under the fold", "");
    for (const f of is.fold) o.push(`- **${f.label}:** ${f.text}`);
    o.push("", "### Full key", "");
    for (const k of is.privateKey) {
      o.push(`**${k.section}**`, "");
      for (const l of k.lines) o.push(`- ${l}`);
      o.push("");
    }
    o.push("### Sources", "");
    for (const m of is.manifest) o.push(`- ${m.item}: ${m.source}${m.url ? ` <${m.url}>` : ""}${m.checked ? ` (${m.checked})` : ""}`);
    o.push("", "### Why each personal item appeared", "");
    for (const e of is.evidence) o.push(`- \`${e.ref}\` from ${e.source}: ${e.reason}${e.excerpt ? ` ("${e.excerpt}")` : ""}`);
    o.push("");
  }
  return o.join("\n");
}

function report(ds: typeof run.days, cs: Check[]): string {
  const o: string[] = [
    "# Dodo Daily: 14-day content variation report",
    "",
    `Simulated run, ${ds[0]!.issue.planDate} to ${ds.at(-1)!.issue.planDate}, from fictional fixtures with no news feed (the evergreen reserve carried every story). Each issue was snapshotted, delivered once to a simulated DM, and only then advanced the freshness ledger, exactly as the bot does. Every third day the simulated reader missed a saved word, to exercise spaced review.`,
    "",
    "## Checks",
    "",
    ...cs.map((c) => `- ${c.pass ? "PASS" : "**FAIL**"} ${c.name}: ${c.detail}`),
    "",
    "## Day by day",
    "",
    "| Date | Page 2 lead | Page 3 story | Main game | Hunt | Review words | Listings | Club idea | Notes |",
    "|---|---|---|---|---|---|---|---|---|",
  ];
  for (const d of ds) {
    const is = d.issue;
    const notes: string[] = [];
    if (is.news.second) notes.push(`also: ${is.news.second.headline}`);
    if (!is.news.second && is.news.later?.length) notes.push(`later this week: ${is.news.later.length}`);
    if (is.scratch.quote) notes.push("saved quote printed");
    if (d.missed.length) notes.push(`reader missed ${d.missed.join(", ")}`);
    const reserve = is.privateKey.find((k) => k.section === "Story reserve");
    if (reserve) notes.push(reserve.lines.join(" "));
    o.push(
      `| ${weekdayName(is.planDate).slice(0, 3)} ${is.planDate} | ${cell(is.news.lead.headline)} (${is.news.lead.subject}) | ${cell(is.discover.story.headline)} (${is.discover.story.subject}) | ${is.scratch.main.type} | ${is.discover.hunt.mode}, ${is.discover.hunt.entries.length} words | ${d.dueReview.map((r) => `${r.key}${r.printed ? "" : " (missing)"}`).join(", ") || "none due"} | ${is.news.listings.map((l) => `${cell(l.title)} (${l.price})`).join("; ") || "none"} | ${is.news.brief ? "yes" : "cooldown"} | ${cell(notes.join("; "))} |`,
    );
  }
  o.push("", "## How repeats were avoided", "", "- Stories: 30-day window by topic id plus headline similarity; no subject two days running; pages 2 and 3 always differ in subject.", "- Games: a rolling bag (macros about twice a week, the other five about once) and never the same type two days running.", "- Macro foods: 14-day window per food; each set mixes a staple, a takeout item, a gym item and a surprising pair.", "- Word hunt: the mode changes daily; missed words return on days 1, 3, 7 and 14 after a miss.", "- Listings: an event is printed once; cancelled, sold-out, over-$100 and too-late events are rejected.", "- Club idea: at most once per 14 days, never the same idea twice.", "");
  return o.join("\n");
}

function cell(s: string): string {
  return s.replace(/\|/g, "/").replace(/\n/g, " ");
}

function referenceCheck(issues: Issue[], ref: string): Check {
  const words = (s: string) => s.toLowerCase().replace(/[^a-z0-9' ]+/g, " ").split(/\s+/).filter(Boolean);
  const grams = new Set<string>();
  const rw = words(ref);
  for (let i = 0; i + 8 <= rw.length; i++) grams.add(rw.slice(i, i + 8).join(" "));
  const hits: string[] = [];
  for (const is of issues) {
    const w = words(JSON.stringify([is.planner, is.news, is.discover.story, is.scratch]));
    for (let i = 0; i + 8 <= w.length; i++) {
      const g = w.slice(i, i + 8).join(" ");
      if (grams.has(g)) hits.push(`${is.planDate}: "${g}"`);
    }
  }
  return { name: "No 8-word run copied from the reference editions", pass: hits.length === 0, detail: hits.slice(0, 5).join("; ") || `${grams.size} reference phrases checked` };
}
