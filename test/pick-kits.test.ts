import { test } from "node:test";
import assert from "node:assert/strict";
import { collectionForChannel } from "../src/collections.js";
import { planGarden, renderGarden, sectionCategoryName, sectionOfCategory, type GCategory, type GChannel } from "../src/garden.js";
import { KITS, kit, planKit, renderKit } from "../src/kits.js";
import { filterOptimize, planOptimize } from "../src/optimize.js";
import { allPick, decodePick, describePick, encodePick, filterGarden, GARDEN_PARTS, type Pick } from "../src/pick.js";

const NOW = Date.parse("2026-12-17T12:00:00Z");
const DAY = 86_400_000;
const members = [
  { id: "u1", name: "c vree" },
  { id: "u2", name: "Lil d brony" },
];
const categories: GCategory[] = [
  { id: "k-life", name: "life", position: 0 },
  { id: "k-fun", name: "fun", position: 1 },
  { id: "k-games", name: "🎮 Games", position: 2 },
];
const layout: [string, string, number][] = [
  ["k-life", "general", 1],
  ["k-fun", "general", 2],
  ["k-life", "lil-journal", 3],
  ["k-life", "skin-track", 1],
  ["k-fun", "money-track", 4],
  ["k-fun", "emotions-from-media", 90],
  ["k-fun", "mood", 1],
  ["k-games", "korean-ow", 1],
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
const idOf = (name: string, parent?: string) => channels.find((c) => c.name === name && (!parent || c.parentId === parent))!.id;
const garden = () => planGarden(channels, categories, members, { now: NOW });

test("two channels with the same name in one area don't both stay #general", () => {
  const p = garden();
  const hq = p.placements.filter((x) => x.section === "hq").map((x) => x.name);
  assert.equal(new Set(hq).size, hq.length, hq.join());
  const r = p.renames.find((x) => x.channelId === idOf("general", "k-fun"));
  assert.equal(r?.to, "general-fun");
  assert.ok(!p.renames.some((x) => x.channelId === idOf("general", "k-life")), "the first one keeps its name");
});

test("no second journal for someone who already has one", () => {
  const p = garden();
  assert.ok(!p.creates.some((c) => c.name === "lil-journal"));
  assert.ok(p.creates.some((c) => c.name === "c-journal"));
});

test("channels in a kit's own category (🎮 Games) stay put", () => {
  assert.equal(sectionOfCategory("🎮 Games", members), "extra:games");
  assert.equal(sectionCategoryName("extra:games", members), "🎮 Games");
  const p = garden();
  assert.ok(!p.placements.some((x) => x.channelId === idOf("korean-ow")));
  assert.ok(!p.unsure.some((x) => x.channelId === idOf("korean-ow")));
  assert.ok(!p.removeCategories.some((c) => c.id === "k-games"));
});

test("picks survive the trip through a button id", () => {
  const pick: Pick = { parts: new Set(["sort", "create"]), areas: new Set(["body", "private"]) };
  const [p, a] = encodePick(pick);
  const back = decodePick(p, a);
  assert.deepEqual([...back.parts].sort(), ["create", "sort"]);
  assert.deepEqual([...back.areas].sort(), ["body", "private"]);
  assert.equal(decodePick().parts.size, allPick().parts.size, "missing means everything");
  assert.equal(describePick(allPick(), GARDEN_PARTS), null);
  assert.match(describePick(pick, GARDEN_PARTS)!, /sort channels into areas, add missing channels · in 💪 Body, 🔒 private/);
});

test("everything picked changes nothing about the plan", () => {
  const p = garden();
  const f = filterGarden(p, allPick(), members);
  assert.deepEqual(f.moves, p.moves);
  assert.deepEqual(f.creates, p.creates);
  assert.deepEqual(f.archives, p.archives);
  assert.deepEqual(f.renames, p.renames);
  assert.equal(f.reorder, true);
});

test("only new channels in one area: nothing moves, nothing archived, order kept", () => {
  const f = filterGarden(garden(), { parts: new Set(["create"]), areas: new Set(["goals"]) }, members);
  assert.equal(f.moves.length, 0);
  assert.equal(f.archives.length, 0);
  assert.equal(f.renames.length, 0);
  assert.equal(f.removeCategories.length, 0);
  assert.equal(f.reorder, false);
  assert.ok(f.creates.length > 0 && f.creates.every((c) => c.section === "goals"));
  assert.ok(f.placements.every((p) => p.section === "goals" || p.section === "archive"));
});

test("sorting without archiving sends quiet channels to their area instead", () => {
  const p = garden();
  assert.ok(p.archives.some((a) => a.channelId === idOf("emotions-from-media")));
  const f = filterGarden(p, { parts: new Set(["sort"]), areas: allPick().areas }, members);
  assert.equal(f.archives.length, 0);
  const m = f.moves.find((x) => x.channelId === idOf("emotions-from-media"));
  assert.equal(m?.to, "heart");
  assert.equal(f.placements.find((x) => x.channelId === idOf("emotions-from-media"))?.section, "heart");
  const text = renderGarden(f, members, new Map(channels.map((c) => [c.id, c.name])));
  assert.doesNotMatch(text, /Archive/);
});

test("moves into areas that aren't picked are left out", () => {
  const f = filterGarden(garden(), { parts: allPick().parts, areas: new Set(["body"]) }, members);
  assert.ok(f.moves.every((m) => m.to === "body"));
  assert.ok(f.moves.some((m) => m.channelId === idOf("skin-track")));
});

test("optimizer picks: topics and guide only when picked", () => {
  const p = planOptimize({ channels, categories, members, topics: new Map(), counts: new Map([[idOf("skin-track"), 50]]), basis: "you", garden: { now: NOW } });
  const none = filterOptimize(p, { parts: new Set(["sort"]), areas: allPick().areas }, members);
  assert.equal(none.topics.length, 0);
  assert.equal(none.guide, false);
  assert.ok(!none.garden.creates.some((c) => c.name === "server-guide"));
  const guideOnly = filterOptimize(p, { parts: new Set(["guide"]), areas: new Set(["body"]) }, members);
  assert.ok(guideOnly.garden.creates.some((c) => c.name === "server-guide"), "the guide channel comes with the guide even outside picked areas");
  assert.equal(guideOnly.garden.moves.length, 0);
});

test("kits: every area kit's channels file into that area, and kits fit Discord's limits", () => {
  assert.ok(KITS.length <= 25);
  assert.equal(new Set(KITS.map((k) => k.key)).size, KITS.length);
  for (const k of KITS) {
    for (const c of k.channels) {
      if (c.collection && k.section !== "private:me" && k.key !== "birthdays") assert.equal(collectionForChannel(c.name), c.collection, `${k.key}: #${c.name}`);
    }
  }
  assert.equal(collectionForChannel("birthdays"), "people");
});

test("building a kit adds only what's missing, and nothing else", () => {
  const withSkin = [...channels, { ...channels[0]!, id: "h", name: "health", parentId: "k-life" }];
  const p = planKit(kit("body")!, withSkin, categories.map((c) => c.name), members, "u1");
  assert.deepEqual(p.existing.map((e) => e.name), ["health"]);
  assert.deepEqual(p.garden.creates.map((c) => c.name), ["meals", "skincare"]);
  assert.equal(p.garden.moves.length + p.garden.archives.length + p.garden.renames.length + p.garden.removeCategories.length, 0);
  assert.equal(p.garden.reorder, false);
  assert.equal(p.newCategory, true);
  assert.match(renderKit(p, members), /💪 Body\*\* \(new category\)/);
});

test("the games kit makes its own category; the journal kit is private to whoever builds it", () => {
  const g = planKit(kit("games")!, channels, categories.map((c) => c.name), members, "u1");
  assert.equal(g.section, "extra:games");
  assert.equal(g.newCategory, false);
  const j = planKit(kit("journal")!, channels, categories.map((c) => c.name), members, "u2");
  assert.equal(j.section, "private:u2");
  assert.deepEqual(j.existing.map((e) => e.name), ["lil-journal"]);
  assert.match(renderKit(j, members), /already have all of it/);
});
