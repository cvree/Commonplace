import { test } from "node:test";
import assert from "node:assert/strict";
import { collectionForChannel } from "../src/collections.js";
import type { GCategory, GChannel } from "../src/garden.js";
import { GROWTH, GUIDE_CHANNEL, channelRank, planOptimize, renderGuide, renderOptimize, tidyName } from "../src/optimize.js";

const NOW = Date.parse("2026-12-16T12:00:00Z");
const DAY = 86_400_000;
const members = [{ id: "u1", name: "Sam" }];

const categories: GCategory[] = [
  { id: "k-misc", name: "Stuff", position: 0 },
  { id: "k-fun", name: "✨ Fun ✨", position: 1 },
];
// [category, channel, days since last message, messages in the window, topic]
const layout: [string, string, number, number, string | null][] = [
  ["k-misc", "general", 1, 40, null],
  ["k-misc", "📚┃Quotes to Quote!", 2, 5, null],
  ["k-misc", "anatomy-notes", 1, 3, "Already has a topic."],
  ["k-fun", "jobs", 1, 120, null],
  ["k-fun", "ai-proj", 2, 80, null],
  ["k-fun", "sleep-track", 3, 30, null],
  ["k-fun", "budget", 4, 2, null],
  ["k-fun", "quotes-to-quote", 5, 1, null], // the clean name the decorated channel wants is taken
];
const channels: GChannel[] = layout.map(([parentId, name, days], i) => ({
  id: `c${i}`,
  name,
  kind: "text",
  parentId,
  position: i,
  createdAt: NOW - 400 * DAY,
  lastActivity: NOW - days * DAY,
  mode: "full",
  privateTo: null,
}));
const counts = new Map(layout.map(([, , , n], i) => [`c${i}`, n]));
const topics = new Map(layout.map(([, , , , t], i) => [`c${i}`, t]));
const idOf = (name: string) => channels.find((c) => c.name === name)!.id;
const plan = () => planOptimize({ channels, categories, members, topics, counts, basis: "you", garden: { now: NOW } });

test("tidy names: lowercase words and hyphens, no decorations", () => {
  assert.equal(tidyName("📚┃Quotes to Quote!"), "quotes-to-quote");
  assert.equal(tidyName("✨-mom's-recipes-✨"), "moms-recipes");
  assert.equal(tidyName("work・schedule"), "work-schedule");
  assert.equal(tidyName("general"), "general");
  assert.equal(tidyName("🔥"), "🔥"); // nothing left: keep it
});

test("every growth channel files itself into its own collection", () => {
  for (const [area, list] of Object.entries(GROWTH)) {
    for (const g of list) assert.equal(collectionForChannel(g.name), g.collection, `${area}: #${g.name}`);
  }
});

test("busiest areas go to the top, right under HQ", () => {
  const p = plan();
  assert.equal(p.garden.order[0], "hq");
  assert.equal(p.garden.order[1], "work"); // jobs + ai-proj = 200 messages
  assert.ok(p.garden.order.indexOf("body") < p.garden.order.indexOf("money"));
  assert.equal(p.ranking[0]!.section, "work");
  const share = p.ranking.reduce((a, r) => a + r.share, 0);
  assert.ok(Math.abs(share - 1) < 1e-9);
});

test("busy areas get the channels they're missing, and quiet ones don't", () => {
  const p = plan();
  const grown = p.grown.map((g) => `${g.section}:${g.name}`);
  assert.ok(grown.includes("work:wins"), grown.join());
  assert.ok(!grown.some((g) => g.startsWith("work:career") || g.startsWith("work:projects")), "work already has career and projects");
  assert.ok(!grown.some((g) => g.startsWith("money:")), "money is quiet");
  assert.ok(p.grown.length <= 6);
});

test("names get tidied, but never into a name another channel has", () => {
  const p = plan();
  assert.ok(!p.garden.renames.some((r) => r.channelId === idOf("📚┃Quotes to Quote!") && r.to === "quotes-to-quote"));
  const names = new Set(channels.map((c) => c.name));
  for (const r of p.garden.renames) {
    assert.ok(!names.has(r.to) || r.to === r.from, `#${r.to} clashes`);
    assert.equal(r.from, channels.find((c) => c.id === r.channelId)!.name, "renames show the name people see now");
  }
});

test("empty topics are filled; existing topics are left alone", () => {
  const p = plan();
  const t = new Map(p.topics.map((x) => [x.channelId, x.topic]));
  assert.ok(t.get(idOf("jobs"))?.includes("Jobs"));
  assert.ok(t.get(idOf("general")));
  assert.ok(!t.has(idOf("anatomy-notes")));
});

test("a server guide is added once", () => {
  const p = plan();
  assert.equal(p.garden.creates.filter((c) => c.name === GUIDE_CHANNEL).length, 1);
  const withGuide = [...channels, { ...channels[0]!, id: "g", name: GUIDE_CHANNEL, mode: "off" as const }];
  const again = planOptimize({ channels: withGuide, categories, members, topics, counts, basis: "you", garden: { now: NOW } });
  assert.equal(again.garden.creates.filter((c) => c.name === GUIDE_CHANNEL).length, 0);
});

test("channel order: guide and HQ channels first, then busiest", () => {
  const p = plan();
  const rank = channelRank(p);
  const sorted = [
    ["c3", "jobs"],
    ["x", GUIDE_CHANNEL],
    ["c4", "ai-proj"],
    ["y", "today"],
  ].sort((a, b) => rank(a[0]!, a[1]!) - rank(b[0]!, b[1]!));
  assert.deepEqual(sorted.map((s) => s[1]), [GUIDE_CHANNEL, "today", "jobs", "ai-proj"]);
});

test("the preview fits in one message and says what it's based on", () => {
  const p = plan();
  const text = renderOptimize(p, members, new Map(channels.map((c) => [c.id, c.name])));
  assert.ok(text.length <= 2000);
  assert.match(text, /your messages/);
  assert.match(text, /💼 Work \d+%/);
  assert.match(text, /#server-guide/);
  const empty = planOptimize({ channels, categories, members, topics, counts: new Map(), basis: "everyone", garden: { now: NOW } });
  assert.match(renderOptimize(empty, members, new Map()), /don't have messages/);
});

test("the guide lists sections with clickable channels and folds the archive", () => {
  const text = renderGuide([
    { name: "🧭 HQ", blurb: "Drop things, check in, ask.", channels: [{ id: "1", topic: "Drop anything here. I'll sort it." }] },
    { name: "💼 Work", blurb: null, channels: [{ id: "2", topic: null }] },
    { name: "Empty", blurb: null, channels: [] },
    { name: "🗄️ Archive", blurb: null, channels: [], archive: true },
  ]);
  assert.match(text, /\*\*🧭 HQ\*\*: Drop things/);
  assert.match(text, /<#1> Drop anything here\./);
  assert.match(text, /<#2>/);
  assert.doesNotMatch(text, /Empty/);
  assert.match(text, /Archive\*\*: quiet channels/);
});
