import { test } from "node:test";
import assert from "node:assert/strict";
import { Collection, type Client, type Guild, type Message } from "discord.js";
import { Store } from "../src/db.js";
import { Routines } from "../src/routines.js";
import { localClock } from "../src/time.js";
import { BUILTIN_TRACKERS } from "../src/checkins.js";
import { datedLine, findDuplicates, likeness, nameWords, planTidy, renderPrune, renderTidy, tidyIsEmpty, type TChannel, type TidyInput } from "../src/steward.js";
import { addMessage } from "./helpers.js";

const NOW = Date.parse("2026-12-19T12:00:00Z");
const DAY = 86_400_000;

// ───────────────────────── similar names ─────────────────────────

test("channel names fold plurals and synonyms, and skip filler words", () => {
  assert.deepEqual(nameWords("skin-track"), ["skin"]);
  assert.deepEqual(nameWords("🍽️┃Food Log"), ["meal"]);
  assert.deepEqual(nameWords("my-workouts"), ["fitness"]);
  assert.deepEqual(nameWords("quotes-to-quote"), ["quote", "to"]);
});

test("likeness: same name, same words, and channels that only share a bucket", () => {
  assert.equal(likeness("Skin Track", "skin-track").score, 1);
  assert.ok(likeness("skincare", "skin-track").score >= 0.9, "skincare and skin-track mean the same thing");
  assert.ok(likeness("meals", "food").score >= 0.9);
  assert.ok(likeness("gym", "workouts").score >= 0.9);
  assert.equal(likeness("sleep", "workouts").score, 0, "both health, but different things");
  assert.equal(likeness("gifts", "anatomy").score, 0);
});

test("a new #weight repeats #skin-track when weight already logs there, even though the names share nothing", () => {
  const others = [
    { id: "skin", name: "skin-track", archived: false, messages: 120 },
    { id: "health", name: "health", archived: false, messages: 4 },
  ];
  const trackers = [{ words: ["weight"], label: "⚖️ Weight", channelId: "skin" }];
  const [m] = findDuplicates("weight", "new", others, trackers);
  assert.equal(m!.id, "skin");
  assert.match(m!.why, /already log ⚖️ Weight there/);
  assert.equal(findDuplicates("weight", "new", others, []).length, 0, "without the check-in it's just a new channel");
});

test("duplicates: a live channel beats an archived one, and the archived one is still offered", () => {
  const others = [
    { id: "a", name: "meals", archived: true, messages: 40 },
    { id: "b", name: "food", archived: false, messages: 3 },
  ];
  const list = findDuplicates("food-log", "new", others);
  assert.deepEqual(list.map((m) => m.id), ["b", "a"]);
  assert.equal(list[1]!.archived, true);
});

// ───────────────────────── the weekly tidy ─────────────────────────

function server(): TidyInput {
  const ch = (id: string, parentId: string, position: number, quietDays: number | null, createdDaysAgo = 300): TChannel => ({
    id,
    name: id,
    kind: "text",
    parentId,
    position,
    createdAt: NOW - createdDaysAgo * DAY,
    lastActivity: quietDays === null ? null : NOW - quietDays * DAY,
  });
  return {
    channels: [
      ch("gifts", "people", 0, 40),
      ch("tastes", "people", 1, 2),
      ch("birthdays", "people", 2, 200),
      ch("skin-track", "body", 0, 1),
      ch("weight", "body", 1, 90),
      ch("brand-new", "body", 2, null, 3),
      ch("old-meals", "archive", 0, 400),
      ch("never", "archive", 1, null),
      ch("skincare-old", "archive", 2, 300),
      ch("comeback", "archive", 3, 1),
      { ...ch("voice", "people", 0, null), kind: "voice" },
    ],
    categories: [
      { id: "people", name: "People", position: 0 },
      { id: "body", name: "Skin Health & Weight", position: 1 },
      { id: "archive", name: "🗄️ Archive", position: 2 },
    ],
    archiveId: "archive",
    now: NOW,
    quietDays: 60,
    recent: new Map([
      ["tastes", 25],
      ["skin-track", 40],
      ["gifts", 0],
      ["comeback", 5],
    ]),
    totals: new Map([
      ["skin-track", 300],
      ["old-meals", 2],
      ["skincare-old", 30],
      ["comeback", 12],
    ]),
    pins: new Set(),
    protect: new Set(),
    homes: new Map([["comeback", "people"]]),
    archivedAt: new Map([["never", NOW - 30 * DAY]]),
  };
}

test("weekly tidy: quiet channels archive, a channel used again goes home, busy ones move up, categories never change", () => {
  const plan = planTidy(server());
  assert.deepEqual(plan.archive.map((a) => a.id).sort(), ["birthdays", "weight"]);
  assert.ok(!plan.archive.some((a) => a.id === "brand-new"), "too new to judge");
  assert.deepEqual(plan.revive, [{ id: "comeback", name: "comeback", to: "people", toName: "People" }]);
  const people = plan.reorder.find((r) => r.categoryId === "people")!;
  assert.deepEqual(people.order, ["tastes", "comeback", "gifts"], "busy first, the comeback next, quiet last");
  assert.deepEqual(people.risers, ["tastes"]);
  // Nothing ever moves to a different live category.
  assert.ok(plan.archive.every((a) => a.from === "people" || a.from === "body"));
});

test("pins keep their exact spot and never archive; protected channels don't archive either", () => {
  const input = server();
  input.pins = new Set(["birthdays"]);
  input.protect = new Set(["weight"]);
  const plan = planTidy(input);
  assert.ok(!plan.archive.some((a) => a.id === "birthdays" || a.id === "weight"));
  const people = plan.reorder.find((r) => r.categoryId === "people")!;
  assert.equal(people.order[2], "birthdays", "pinned third, stays third");
});

test("a category always keeps one channel", () => {
  const input = server();
  input.channels = input.channels.filter((c) => c.parentId !== "body" || c.id === "weight");
  const plan = planTidy(input);
  assert.ok(!plan.archive.some((a) => a.id === "weight"));
});

test("the archive gets weeded: never-used, twins of live channels, and nearly-empty old ones", () => {
  const plan = planTidy(server());
  const byId = new Map(plan.prune.map((p) => [p.id, p]));
  assert.equal(byId.get("never")?.action, "delete");
  assert.equal(byId.get("skincare-old")?.action, "merge");
  assert.equal(byId.get("skincare-old")?.into?.id, "skin-track");
  assert.equal(byId.get("old-meals")?.action, "delete", "2 messages, quiet over a year");
  assert.ok(!byId.has("comeback"), "coming back, not dead");
  assert.match(renderPrune(plan.prune), /merge into <#skin-track>/);
});

test("an already tidy server is left alone", () => {
  const input = server();
  input.channels = input.channels.filter((c) => c.id === "skin-track" || c.id === "tastes");
  const plan = planTidy(input);
  assert.ok(tidyIsEmpty(plan));
  assert.match(renderTidy(plan, true), /Everything's where it should be/);
});

test("the tidy summary names what moved up, what came back and what archived", () => {
  const text = renderTidy(planTidy(server()), true);
  assert.match(text, /Moved up.*<#tastes>/);
  assert.match(text, /Back from the archive.*<#comeback> → People/);
  assert.match(text, /Archived.*<#weight> \(90d\)/);
  assert.ok(text.length < 2000);
});

// ───────────────────────── dated log lines ─────────────────────────

test("dated lines: 12.18 is December 18th, and a date after today is last year", () => {
  assert.deepEqual(datedLine("12.18 weight 178.6 10:20am", "2026-12-19"), { day: "2026-12-18", rest: "weight 178.6 10:20am" });
  assert.deepEqual(datedLine("12/3 weight 180", "2026-12-19"), { day: "2026-12-03", rest: "weight 180" });
  assert.equal(datedLine("12.20 weight 180", "2026-12-19")!.day, "2025-12-20");
  assert.equal(datedLine("178.6 at 7am", "2026-12-19"), null, "a weight isn't a date");
  assert.equal(datedLine("13.40 something", "2026-12-19"), null);
});

// ───────────────────────── weight logged in #skin-track ─────────────────────────

function fakeServer() {
  const channels = new Collection<string, unknown>();
  const sent: string[] = [];
  const skin = { id: "skin", name: "skin-track", type: 0, send: async (p: { content: string }) => void sent.push(p.content) };
  const weight = { id: "weightch", name: "weight", type: 0, send: async (p: { content: string }) => void sent.push(p.content) };
  channels.set("skin", skin);
  channels.set("weightch", weight);
  const member = { id: "u1", displayName: "c vree", user: { bot: false } };
  const guild = { id: "g1", name: "Home", members: { cache: new Collection([["u1", member]]), me: { id: "bot", permissions: { has: () => true } } }, channels: { cache: channels } };
  const client = { user: { id: "bot" }, guilds: { cache: new Collection([["g1", guild]]) }, channels: { fetch: async () => null } };
  const store = new Store(":memory:");
  const routines = new Routines(() => client as unknown as Client, store, { timezone: "UTC", morningHour: 99, feature: async () => "" as never, featureOn: () => false });
  return { routines, store, guild: guild as unknown as Guild, sent };
}

const post = (content: string, channelId = "skin", name = "skin-track") => {
  const reacts: string[] = [];
  const m = { content, guild: { id: "g1" }, channelId, channel: { id: channelId, name }, author: { id: "u1" }, react: async (e: string) => void reacts.push(e), reply: async () => {} };
  return { m: m as unknown as Message, reacts };
};

test("moving #weight into #skin-track: weight logs there, old dated lines fill the chart, and food notes stay notes", async () => {
  const { routines, store, guild } = fakeServer();
  const weight = BUILTIN_TRACKERS.find((t) => t.id === "weight")!;
  assert.deepEqual(routines.trackersIn(guild, "weightch").map((t) => t.id), ["weight"], "#weight is weight's channel by name");
  addMessage(store, "skin", "12.16 weight 177.0 10:44am", { guild: "g1", at: Date.parse("2026-12-16T18:44:00Z") });
  addMessage(store, "skin", "12.17 food\n\nAte some rice from poki land. Approximately 3 spoon fulls.", { guild: "g1" });
  addMessage(store, "skin", "12.18 weight 178.6 10:20am", { guild: "g1" });
  const r = await routines.pointTracker(guild, "weight", "skin");
  assert.equal(r?.imported, 2);
  assert.equal(routines.checkins.loggedOn("g1", "u1", "weight", "2026-12-16"), true);
  assert.equal(routines.checkins.loggedOn("g1", "u1", "weight", "2026-12-17"), false, "the food note isn't a weight");
  assert.equal(await routines.pointTracker(guild, "weight", "skin").then((x) => x?.imported), 0, "pointing again doesn't double up");
  assert.deepEqual(routines.trackersIn(guild, "skin").map((t) => t.id), ["weight"]);
  assert.deepEqual(routines.trackersIn(guild, "weightch"), [], "#weight no longer owns weight");

  // New lines in #skin-track: a weight logs (on its own date), anything else is left alone.
  const today = localClock("UTC").date;
  const [, mm, dd] = today.split("-");
  const line = post(`${Number(mm)}.${Number(dd)} weight 179.2 9:05am`);
  assert.equal(await routines.onChannelMessage(line.m), true);
  assert.deepEqual(line.reacts, ["✅"]);
  assert.equal(routines.checkins.loggedOn("g1", "u1", "weight", today), true);
  assert.equal(await routines.onChannelMessage(post("12.18 note my brain feels slower. Went to bed 3x late").m), false);
  assert.equal(await routines.onChannelMessage(post("12.17 food 3 spoon fulls").m), false);
  void weight;
});

test("a channel named for the check-in still takes bare numbers", async () => {
  const { routines, store, guild } = fakeServer();
  store.setState("ck-chan:g1:weight", "weightch");
  routines.checkins.setOn("g1", "u1", BUILTIN_TRACKERS.find((t) => t.id === "weight")!, true, localClock("UTC").date);
  assert.equal(await routines.onChannelMessage(post("182.4 at 7am", "weightch", "weight").m), true);
  void guild;
});
