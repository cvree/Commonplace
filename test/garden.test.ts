import { test } from "node:test";
import assert from "node:assert/strict";
import { collectionForChannel } from "../src/collections.js";
import { ownerOf, planGarden, planIsEmpty, planSummary, renderGarden, sectionOfCategory, snowflakeTime, type GChannel, type GCategory } from "../src/garden.js";

const NOW = Date.parse("2026-12-14T12:00:00Z");
const DAY = 86_400_000;
const members = [
  { id: "u1", name: "Sam" },
  { id: "u2", name: "Alex" },
];

// A real household server's layout (names changed).
const categories: GCategory[] = [
  { id: "k-other", name: "Other", position: 0 },
  { id: "k-school", name: "sam school s.26", position: 1 },
  { id: "k-cgoals", name: "Sam Goals", position: 2 },
  { id: "k-cfun", name: "Sam Fun", position: 3 },
  { id: "k-dgoals", name: "Alex Goals", position: 4 },
];
const layout: [string, string, number | null][] = [
  // [category, channel, days since last message (null = never)]
  ["k-other", "gifts", 3],
  ["k-other", "tastes", 20],
  ["k-other", "certs-or-participation", 120],
  ["k-school", "weekly-schedule", 2],
  ["k-school", "anatomy", 1],
  ["k-cgoals", "life-goals", 10],
  ["k-cgoals", "self-goals", 30],
  ["k-cgoals", "relationship-goals", 5],
  ["k-cgoals", "informative-youtubers", 15],
  ["k-cgoals", "gratitude", 4],
  ["k-cgoals", "people-track", 40],
  ["k-cgoals", "jobs", 8],
  ["k-cgoals", "schools", 200],
  ["k-cfun", "general", 1],
  ["k-cfun", "emotions-from-media", 12],
  ["k-cfun", "skin-track", 2],
  ["k-cfun", "vocab-words", 6],
  ["k-cfun", "carnivore-info", 90],
  ["k-cfun", "physical-projects", 75],
  ["k-cfun", "cooking", 9],
  ["k-cfun", "fun-science-channels", 61],
  ["k-cfun", "daily-task", 1],
  ["k-cfun", "ai-proj", 3],
  ["k-cfun", "quotes-to-quote", 2],
  ["k-cfun", "ai-school", 7],
  ["k-dgoals", "google-forms", 300],
  ["k-dgoals", "general", 2],
  ["k-dgoals", "alex-news", 100],
  ["k-dgoals", "meaningful-songs", 14],
  ["k-dgoals", "life-goals", 21],
  ["k-dgoals", "sleep-track", 1],
  ["k-dgoals", "food-track", 1],
  ["k-dgoals", "devotional", 3],
  ["k-dgoals", "work-schedule", 5],
  ["k-dgoals", "body-track", 4],
  ["k-dgoals", "food-to-make", 25],
  ["k-dgoals", "alex-like", 33],
];
const channels: GChannel[] = layout.map(([parentId, name, days], i) => ({
  id: `c${i}`,
  name,
  kind: "text",
  parentId,
  position: i,
  createdAt: NOW - 400 * DAY,
  lastActivity: days === null ? null : NOW - days * DAY,
  mode: "full",
  privateTo: null,
}));
const idOf = (name: string, parent?: string) => channels.find((c) => c.name === name && (!parent || c.parentId === parent))!.id;

test("channel names map to the right life bucket", () => {
  const expect: Record<string, string | null> = {
    "skin-track": "skin", "body-track": "health", "habit-track": "health", "sleep-track": "health", "food-track": "meals", "food-to-make": "meals",
    "carnivore-info": "meals", cooking: "meals", "emotions-from-media": "mood", "meaningful-songs": "mood", gratitude: "faith",
    devotional: "faith", "vocab-words": "learning", "informative-youtubers": "learning", "fun-science-channels": "learning",
    "ai-school": "learning", "alex-news": "learning", "quotes-to-quote": "quotes", "life-goals": "goals",
    "self-goals": "goals", "relationship-goals": "relationship", "people-track": "people", gifts: "gifts", tastes: "tastes",
    "alex-like": "tastes", jobs: "career", schools: "career", "certs-or-participation": "career", "physical-projects": "projects",
    "ai-proj": "projects", "daily-task": "todo", "weekly-schedule": "schedule", "work-schedule": "schedule", "gift-ideas": "gifts",
    "sam-skin": "skin", random: null, "google-forms": null, anatomy: null,
  };
  for (const [name, want] of Object.entries(expect)) assert.equal(collectionForChannel(name), want, name);
});

test("owners come from the channel or category name", () => {
  assert.equal(ownerOf("life-goals", "Alex Goals", members)?.id, "u2");
  assert.equal(ownerOf("alex-news", null, members)?.id, "u2");
  assert.equal(ownerOf("skin-track", "Sam Fun", members)?.id, "u1");
  assert.equal(ownerOf("gifts", "Other", members), null);
});

test("existing area categories are recognized, emoji or not", () => {
  assert.equal(sectionOfCategory("💪 Body", members), "body");
  assert.equal(sectionOfCategory("BODY", members), "body");
  assert.equal(sectionOfCategory("🗄️ Archive", members), "archive");
  assert.equal(sectionOfCategory("🔒 Alex", members), "private:u2");
  assert.equal(sectionOfCategory("Sam Fun", members), null);
});

test("the real server gets sorted into life areas", () => {
  const plan = planGarden(channels, categories, members, { now: NOW });
  const where = (name: string, parent?: string) => plan.placements.find((p) => p.channelId === idOf(name, parent))?.section;
  assert.equal(where("skin-track"), "body");
  assert.equal(where("sleep-track"), "body");
  assert.equal(where("cooking"), "body");
  assert.equal(where("gratitude"), "heart");
  assert.equal(where("meaningful-songs"), "heart");
  assert.equal(where("vocab-words"), "mind");
  assert.equal(where("quotes-to-quote"), "mind");
  assert.equal(where("gifts"), "people");
  assert.equal(where("alex-like"), "people");
  assert.equal(where("jobs"), "work");
  assert.equal(where("anatomy"), "work", "placed by its category, 'sam school'");
  assert.equal(where("weekly-schedule"), "hq");
  assert.equal(where("general", "k-cfun"), "hq");
  assert.equal(where("life-goals", "k-cgoals"), "goals");

  // Quiet channels are archived, never deleted, and each area keeps at least one channel.
  const archived = plan.archives.map((a) => a.name).sort();
  assert.deepEqual(archived, ["alex-news", "carnivore-info", "certs-or-participation", "fun-science-channels", "google-forms", "physical-projects", "schools"]);
  assert.equal(plan.unsure.length, 0, "google-forms is placed by its category, 'Alex Goals', then archived as quiet");

  // Two #life-goals and two #general end up side by side, so each gets its owner's name.
  const renames = plan.renames.map((r) => `${r.from}→${r.to}`).sort();
  assert.deepEqual(renames, ["general→general-alex", "general→general-sam", "life-goals→life-goals-alex", "life-goals→life-goals-sam"]);

  // Money and Home had nothing, so they get a starter channel; HQ gets #today and #ask; each person a private journal.
  const creates = plan.creates.map((c) => `${c.section}:${c.name}`).sort();
  assert.deepEqual(creates, ["home:home", "hq:ask", "hq:today", "money:money", "private:u1:sam-journal", "private:u2:alex-journal"]);
  assert.ok(plan.creates.find((c) => c.name === "sam-journal")?.mode === "save");

  // Old categories that end up empty are removed.
  assert.deepEqual(plan.removeCategories.map((c) => c.name).sort(), ["Alex Goals", "Other", "Sam Fun", "Sam Goals", "sam school s.26"]);
  assert.deepEqual(plan.order.slice(0, 9), ["hq", "goals", "body", "heart", "mind", "people", "work", "money", "home"]);
  assert.equal(plan.order.at(-1), "archive");

  const text = renderGarden(plan, members, new Map(channels.map((c) => [c.id, c.name])));
  assert.ok(text.length <= 2000, `preview is ${text.length} chars`);
  assert.match(text, /💪 Body\*\*: .*#skin-track/);
  assert.match(text, /Nothing gets deleted/);
  assert.match(planSummary(plan), /quiet to archive/);
});

test("running the gardener again on a tidy server changes nothing", () => {
  const areaCats: GCategory[] = [
    { id: "a-hq", name: "🧭 HQ", position: 0 },
    { id: "a-body", name: "💪 Body", position: 1 },
  ];
  const mk = (id: string, name: string, parentId: string, days: number): GChannel => ({
    id, name, kind: "text", parentId, position: 0, createdAt: NOW - 400 * DAY, lastActivity: NOW - days * DAY, mode: "full", privateTo: null,
  });
  const tidy = [mk("1", "inbox", "a-hq", 1), mk("2", "today", "a-hq", 1), mk("3", "ask", "a-hq", 1), mk("4", "health", "a-body", 2)];
  const plan = planGarden(tidy, areaCats, [], { now: NOW });
  // Only the areas that are missing get a starter; nothing existing moves.
  assert.equal(plan.moves.length, 0);
  assert.equal(plan.archives.length, 0);
  assert.ok(plan.creates.every((c) => c.section !== "hq" && c.section !== "body"));
  const full = [...tidy, ...plan.creates.map((c, i) => mk(`n${i}`, c.name, c.section === "hq" ? "a-hq" : "a-body", 1))];
  const cats = [...areaCats];
  // Simulate the categories being built, then plan again.
  for (const [i, c] of plan.creates.entries()) {
    const name = c.section === "goals" ? "🎯 Goals" : c.section === "heart" ? "💛 Heart" : c.section === "mind" ? "🧠 Mind" : c.section === "people" ? "👥 People" : c.section === "work" ? "💼 Work" : c.section === "money" ? "💵 Money" : "🏠 Home";
    cats.push({ id: `k${i}`, name, position: 9 });
    full.find((x) => x.id === `n${i}`)!.parentId = `k${i}`;
  }
  assert.ok(planIsEmpty(planGarden(full, cats, [], { now: NOW })));
});

test("a quiet channel that gets used again comes back from the archive", () => {
  const cats: GCategory[] = [{ id: "arch", name: "🗄️ Archive", position: 9 }, { id: "a-body", name: "💪 Body", position: 1 }];
  const ch = (id: string, name: string, parentId: string, days: number): GChannel => ({
    id, name, kind: "text", parentId, position: 0, createdAt: NOW - 400 * DAY, lastActivity: NOW - days * DAY, mode: "full", privateTo: null,
  });
  const plan = planGarden([ch("1", "cooking", "arch", 2), ch("2", "skin", "arch", 200), ch("3", "health", "a-body", 1)], cats, [], { now: NOW });
  assert.deepEqual(plan.moves.map((m) => [m.name, m.to, m.why]), [["cooking", "body", "revive"]]);
  assert.equal(plan.placements.find((p) => p.name === "skin")?.section, "archive");
});

test("private channels stay private: they go to their owner's private category", () => {
  const ch: GChannel = { id: "p", name: "skin-track", kind: "text", parentId: null, position: 0, createdAt: NOW - 400 * DAY, lastActivity: NOW, mode: "full", privateTo: "u2" };
  const plan = planGarden([ch], [], members, { now: NOW });
  assert.equal(plan.placements[0]!.section, "private:u2");
  assert.ok(!plan.creates.some((c) => c.section === "private:u2"), "no extra journal: she already has a private channel");
});

test("voice channels and the rules channel are never moved", () => {
  const voice: GChannel = { id: "v", name: "hangout", kind: "voice", parentId: "k-cfun", position: 0, createdAt: 0, lastActivity: null, mode: null, privateTo: null };
  const rules: GChannel = { id: "r", name: "rules", kind: "text", parentId: "k-cfun", position: 0, createdAt: 0, lastActivity: null, mode: "full", privateTo: null, pinned: true };
  const plan = planGarden([voice, rules], categories, members, { now: NOW });
  assert.equal(plan.moves.length, 0);
  assert.ok(!plan.removeCategories.some((c) => c.id === "k-cfun"), "its category still holds the voice channel");
});

test("snowflake ids decode to their time", () => {
  assert.equal(snowflakeTime("175928847299117063"), 1462015105796);
  assert.equal(snowflakeTime(null), null);
});
