import { test } from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { Collection, type Client, type Guild, type Message } from "discord.js";
import { Store } from "../src/db.js";
import { Routines } from "../src/routines.js";
import { localClock } from "../src/time.js";
import { addDays } from "../src/life/schedule.js";
import {
  BUILTIN_TRACKERS,
  CheckinStore,
  draftFromForm,
  findClock,
  firstEmoji,
  guessArea,
  daysLoggedThisWeek,
  quickValues,
  quickStep,
  recentAnswers,
  agoLabel,
  nextTrackerSuggestion,
  parseAnswer,
  parseKind,
  prettyTime,
  sameEmoji,
  shouldAsk,
  sparkline,
  takenAt,
  trackerFromDraft,
  trendLine,
  valueText,
  type CheckinLog,
} from "../src/checkins.js";
import { PLUS, itemFor, pickerPosts, postReactions, roleName, trackerItem } from "../src/roles.js";
import { judgeCategories, planGarden, renderGarden, type GCategory, type GChannel } from "../src/garden.js";

const tr = (id: string) => BUILTIN_TRACKERS.find((x) => x.id === id)!;
const TZ = "America/Los_Angeles";

test("finds a clock time in a reply without eating the number", () => {
  assert.deepEqual(findClock("182.4 at 7:10am")?.clock, { hour: 7, minute: 10 });
  assert.equal(findClock("182.4 at 7:10am")?.rest, "182.4");
  assert.deepEqual(findClock("yes 9pm")?.clock, { hour: 21, minute: 0 });
  assert.deepEqual(findClock("7:45 182")?.clock, { hour: 7, minute: 45 });
  assert.deepEqual(findClock("woke at 6:30")?.clock, { hour: 6, minute: 30 });
  assert.equal(findClock("182.4"), null);
  assert.equal(findClock("4 a day"), null, "a lone 'a' after a space isn't am");
});

test("weight: number plus the time you weighed in", () => {
  const a = parseAnswer(tr("weight"), "182.4 at 7:10am");
  assert.ok(a.ok);
  assert.equal(a.value, 182.4);
  assert.equal(a.unit, "lb");
  assert.deepEqual(a.clock, { hour: 7, minute: 10 });
  const kg = parseAnswer(tr("weight"), "weight: 82,5 kg");
  assert.ok(kg.ok && kg.value === 82.5 && kg.unit === "kg");
  const none = parseAnswer(tr("weight"), "182");
  assert.ok(none.ok && none.clock === null);
  assert.equal(parseAnswer(tr("weight"), "not sure").ok, false);
});

test("yes/no, 1-10 and words answers", () => {
  const meds = parseAnswer(tr("meds"), "yes 9am");
  assert.ok(meds.ok && meds.value === 1 && meds.clock?.hour === 9);
  const no = parseAnswer(tr("meds"), "nope");
  assert.ok(no.ok && no.value === 0);
  assert.equal(parseAnswer(tr("meds"), "maybe").ok, false);
  const mood = parseAnswer(tr("mood"), "7/10");
  assert.ok(mood.ok && mood.value === 7);
  assert.equal(parseAnswer(tr("mood"), "15").ok, false);
  const w = parseAnswer(tr("workout"), "ran 2 miles, 25 min");
  assert.ok(w.ok && w.text === "ran 2 miles, 25 min");
});

test("a time well ahead of now means it was last night", () => {
  const now = Date.parse("2026-12-17T16:00:00Z"); // 8am in LA
  const morning = takenAt(TZ, "2026-12-17", { hour: 7, minute: 10 }, now);
  assert.equal(morning.day, "2026-12-17");
  assert.equal(new Date(morning.at).toISOString(), "2026-12-17T15:10:00.000Z");
  const lastNight = takenAt(TZ, "2026-12-17", { hour: 23, minute: 0 }, now);
  assert.equal(lastNight.day, "2026-12-16");
  assert.equal(takenAt(TZ, "2026-12-17", null, now).at, now);
});

test("asks once, at its time, and stays quiet if you logged first", () => {
  const base = { enabled: true, askAt: "08:00", nowMinutes: 8 * 60 + 1, loggedToday: false, askedToday: false, skippedToday: false, snoozedUntil: null, now: 1000 };
  assert.equal(shouldAsk(base), true);
  assert.equal(shouldAsk({ ...base, nowMinutes: 7 * 60 }), false, "too early");
  assert.equal(shouldAsk({ ...base, loggedToday: true }), false, "logged before the ask");
  assert.equal(shouldAsk({ ...base, askedToday: true }), false, "already asked");
  assert.equal(shouldAsk({ ...base, skippedToday: true }), false);
  assert.equal(shouldAsk({ ...base, askedToday: true, snoozedUntil: 2000 }), false, "snoozed");
  assert.equal(shouldAsk({ ...base, askedToday: true, snoozedUntil: 500 }), true, "snooze is up");
});

const mkLog = (day: string, value: number, over: Partial<CheckinLog> = {}): CheckinLog => ({
  id: 0, guild_id: "g", user_id: "u", tracker_id: "weight", day, value, text: null, unit: "lb", taken_at: null, logged_at: Date.parse(`${day}T15:00:00Z`), source: "dm", ...over,
});

test("trend, days this week and sparkline", () => {
  const history = [mkLog("2026-12-13", 184), mkLog("2026-12-14", 183.6), mkLog("2026-12-15", 183.2), mkLog("2026-12-16", 183)];
  const latest = mkLog("2026-12-17", 182.4);
  const line = trendLine(tr("weight"), [...history, latest], latest);
  assert.match(line, /▼0\.6 lb since last time/);
  assert.match(line, /7-day avg 183\.2/);
  assert.equal(daysLoggedThisWeek(new Set(["2026-12-15", "2026-12-16", "2026-12-17", "2026-12-01"]), "2026-12-17"), 3);
  assert.equal(sparkline([1, 2, 3]).length, 3);
  assert.equal(valueText(tr("meds"), { value: 1, text: null, unit: "" }), "✅ yes");
});

test("suggests one more check-in only once the ones you have stick", () => {
  const days = ["2026-12-11", "2026-12-12", "2026-12-13", "2026-12-14", "2026-12-15"];
  const logs = days.map((day) => ({ tracker_id: "weight", day }));
  assert.equal(nextTrackerSuggestion(["weight"], logs, "2026-12-17", null)?.id, "sleep");
  assert.equal(nextTrackerSuggestion(["weight"], logs.slice(1), "2026-12-17", null), null, "4 of 7 isn't sticking yet");
  assert.equal(nextTrackerSuggestion(["weight"], logs, "2026-12-17", "2026-12-14"), null, "at most once a week");
  assert.equal(nextTrackerSuggestion([], logs, "2026-12-17", null), null);
});

test("making your own: the form becomes a check-in", () => {
  assert.deepEqual(parseKind("yes/no + time"), { kind: "yesno", unit: "" });
  assert.deepEqual(parseKind("1-10"), { kind: "scale", unit: "/10" });
  assert.deepEqual(parseKind("number steps"), { kind: "number", unit: "steps" });
  assert.deepEqual(parseKind("words"), { kind: "text", unit: "" });
  const r = draftFromForm({ name: "💊 Vitamins", emoji: "", question: "", answer: "yes/no and what time", when: "9am" });
  assert.ok(r.ok);
  assert.equal(r.draft.name, "Vitamins");
  assert.equal(r.draft.emoji, "💊");
  assert.equal(r.draft.at, "09:00");
  assert.equal(r.draft.askTime, true);
  assert.match(r.draft.question, /vitamins/i);
  assert.equal(draftFromForm({ name: "  ", emoji: "", question: "", answer: "", when: "" }).ok, false);
  const t = trackerFromDraft(r.draft, "vitamins", "u1");
  assert.equal(t.area, "body");
  assert.equal(t.channel, "vitamins");
  assert.equal(guessArea("Reading", "pages read"), "mind");
  assert.equal(firstEmoji("go 👟 go"), "👟");
  assert.ok(sameEmoji("⚖️", "⚖"));
  assert.equal(prettyTime("08:00"), "8:00 AM");
  assert.equal(prettyTime("21:30"), "9:30 PM");
});

test("the store remembers who's on, when to ask, and what was logged", () => {
  const db = new DatabaseSync(":memory:");
  const s = new CheckinStore(db);
  s.setOn("g", "u", tr("weight"), true, "2026-12-17");
  assert.equal(s.isOn("g", "u", "weight"), true);
  assert.equal(s.user("g", "u", "weight")?.ask_at, "08:00");
  s.setAskAt("g", "u", "weight", "07:30");
  assert.equal(s.user("g", "u", "weight")?.ask_at, "07:30");
  s.setOn("g", "u", tr("journal"), true, "2026-12-17");
  assert.equal(s.user("g", "u", "journal")?.private, 1, "one line a day stays in DMs by default");
  assert.equal(s.loggedOn("g", "u", "weight", "2026-12-17"), false);
  const row = s.log({ guild_id: "g", user_id: "u", tracker_id: "weight", day: "2026-12-17", value: 182, text: null, unit: "lb", taken_at: 1, logged_at: 2, source: "dm" });
  assert.equal(s.loggedOn("g", "u", "weight", "2026-12-17"), true);
  s.deleteLog(row.id);
  assert.equal(s.loggedOn("g", "u", "weight", "2026-12-17"), false);
  const custom = trackerFromDraft({ name: "Steps", emoji: "👟", question: "Steps today?", kind: "number", unit: "steps", askTime: false, at: "21:00" }, s.newId("g", "Steps"), "u");
  s.addCustom("g", custom);
  assert.equal(s.newId("g", "Steps"), "steps-2");
  assert.equal(s.trackers("g").at(-1)?.name, "Steps");
  assert.equal(s.trackers("other").length, BUILTIN_TRACKERS.length, "custom ones belong to their server");
  s.setOn("g", "u", tr("weight"), false, "2026-12-17");
  assert.equal(s.active("g").map((x) => x.tracker_id).join(), "journal");
});

test("the routines menu: sections, emoji, roles and ➕", () => {
  const custom = [trackerFromDraft({ name: "Steps", emoji: "👟", question: "Steps?", kind: "number", unit: "steps", askTime: false, at: "21:00" }, "steps", "u")];
  const posts = pickerPosts(BUILTIN_TRACKERS, custom);
  assert.deepEqual(posts.map((p) => p.slot), ["intro", "daily", "extras", "custom-0"]);
  assert.equal(postReactions(posts[0]!).length, 0);
  assert.equal(postReactions(posts[1]!).length, BUILTIN_TRACKERS.length);
  assert.deepEqual(postReactions(posts[3]!), ["👟", PLUS]);
  assert.equal(itemFor(posts, "daily", "⚖")?.toString() !== "plus" && (itemFor(posts, "daily", "⚖") as { key: string }).key, "t:weight");
  assert.equal(itemFor(posts, "custom-0", PLUS), "plus");
  assert.equal(itemFor(posts, "daily", "🍕"), null);
  assert.equal(roleName(trackerItem(tr("weight"))), "⚖️ Weight");

  // A homemade one reusing an emoji already on the menu is left off, so taps stay unambiguous.
  const clash = [trackerFromDraft({ name: "Scale 2", emoji: "⚖️", question: "?", kind: "number", unit: "", askTime: false, at: "21:00" }, "scale-2", "u")];
  assert.equal(pickerPosts(BUILTIN_TRACKERS, clash).at(-1)!.items.length, 0);

  // Lots of homemade ones split across posts, 20 emoji at most each, with ➕ on the last.
  const many = Array.from({ length: 25 }, (_, n) => ({ ...custom[0]!, id: `c${n}`, emoji: String.fromCodePoint(0x1f400 + n) }));
  const big = pickerPosts(BUILTIN_TRACKERS, many);
  const customPosts = big.filter((p) => p.slot.startsWith("custom-"));
  assert.equal(customPosts.length, 2);
  assert.ok(customPosts.every((p) => postReactions(p).length <= 20));
  assert.equal(customPosts.at(-1)!.plus, true);
  assert.equal(customPosts[0]!.plus, false);
});

// ───────────────────────── respecting the categories people made ─────────────────────────

const NOW = Date.parse("2026-12-17T12:00:00Z");
const DAY = 86_400_000;
const ch = (id: string, name: string, parentId: string | null, position = 0): GChannel => ({
  id, name, kind: "text", parentId, position, createdAt: NOW - 400 * DAY, lastActivity: NOW - DAY, mode: "full", privateTo: null,
});

test("a category you made around something else is kept as it is; one that's already a life area is adopted", () => {
  const cats: GCategory[] = [
    { id: "start", name: "Start Here", position: 0 },
    { id: "games", name: "Esports Lounge", position: 1 },
    { id: "fit", name: "Fitness Stuff", position: 2 },
    { id: "other", name: "Other", position: 3 },
  ];
  const channels = [
    ch("1", "welcome", "start"), ch("2", "rules", "start"), ch("3", "faq", "start"),
    ch("4", "lounge-info", "games"), ch("5", "lounge-chat", "games"), ch("6", "overwatch", "games"),
    ch("7", "workouts", "fit"), ch("8", "sleep", "fit"), ch("9", "meals", "fit"),
    ch("10", "money", "other"), ch("11", "random-stuff", "other"),
    ch("12", "skincare", null),
  ];
  const judged = judgeCategories(channels, cats, []);
  assert.ok(judged.kept.has("start"));
  assert.ok(judged.kept.has("games"));
  assert.equal(judged.adopted.get("fit"), "body");
  assert.ok(!judged.kept.has("other") && !judged.adopted.has("other"), "a catch-all like 'Other' is sorted as usual");

  const plan = planGarden(channels, cats, [], { now: NOW });
  const moved = new Set(plan.moves.map((m) => m.channelId));
  for (const id of ["1", "2", "3", "4", "5", "6", "7", "8", "9"]) assert.ok(!moved.has(id), `channel ${id} stays put`);
  assert.equal(plan.placements.find((p) => p.channelId === "12")?.section, "body", "#skincare joins the body area…");
  assert.equal(plan.adopted?.body?.id, "fit", "…which lives in your own Fitness Stuff category");
  assert.ok(!plan.creates.some((c) => c.section === "body"), "no second Body category");
  assert.deepEqual(plan.removeCategories.map((c) => c.name).sort(), ["Other"]);
  const text = renderGarden(plan, [], new Map(channels.map((c) => [c.id, c.name])));
  assert.match(text, /Fitness Stuff\*\* \(yours\)/);
  assert.match(text, /Keeping your categories as they are\*\*: Start Here, Esports Lounge/);
});

test("an area that already has Dodo's category doesn't adopt a second one", () => {
  const cats: GCategory[] = [
    { id: "body", name: "💪 Body", position: 0 },
    { id: "fit", name: "Gym", position: 1 },
  ];
  const channels = [ch("1", "health", "body"), ch("2", "workouts", "fit"), ch("3", "sleep", "fit")];
  const judged = judgeCategories(channels, cats, []);
  assert.equal(judged.adopted.size, 0);
  assert.equal(judged.kept.size, 0);
});

// ───────────────────────── the DM flow, with a pretend Discord ─────────────────────────


function snowflake(at = Date.now()): string {
  return ((BigInt(at) - 1420070400000n) << 22n).toString();
}

function pretendDiscord() {
  const dms: { id: string; content: string; edits: string[]; components: { toJSON(): unknown }[] }[] = [];
  const dmChannel = {
    isTextBased: () => true,
    messages: { fetch: async (id: string) => ({ edit: async (p: { content: string }) => void dms.find((d) => d.id === id)?.edits.push(p.content) }) },
  };
  let n = 0;
  const member = {
    id: "u1",
    displayName: "c vree",
    user: { bot: false },
    roles: { cache: new Collection<string, unknown>(), add: async () => {}, remove: async () => {} },
    permissions: { has: () => false },
    send: async (p: { content: string; components?: { toJSON(): unknown }[] }) => {
      const id = snowflake(Date.now() + n++);
      dms.push({ id, content: p.content, edits: [], components: p.components ?? [] });
      return { id, channelId: "dm1" };
    },
  };
  const guild = {
    id: "g1",
    name: "Home",
    members: { cache: new Collection([["u1", member]]), fetch: async () => member, me: { id: "bot", permissions: { has: () => false } } },
    channels: { cache: new Collection() },
    roles: { cache: new Collection(), fetch: async () => {} },
  };
  const client = { user: { id: "bot" }, guilds: { cache: new Collection([["g1", guild]]) }, channels: { fetch: async () => dmChannel } };
  const store = new Store(":memory:");
  const routines = new Routines(() => client as unknown as Client, store, {
    timezone: "UTC",
    morningHour: 99,
    feature: async () => "",
    featureOn: () => false,
  });
  return { dms, member, guild: guild as unknown as Guild, routines, store };
}

const dm = (content: string, reference?: string) => {
  const replies: string[] = [];
  const m = { content, author: { id: "u1" }, reference: reference ? { messageId: reference } : null, reply: async (p: { content: string }) => void replies.push(p.content) };
  return { m: m as unknown as Message, replies };
};

test("the weight check-in: asks at its time, logs the answer with the time, and the question turns into the log", async () => {
  const { dms, routines, guild } = pretendDiscord();
  const today = localClock("UTC").date;
  routines.checkins.setOn("g1", "u1", tr("weight"), true, today);
  routines.checkins.setAskAt("g1", "u1", "weight", "00:00"); // due now
  routines.checkins.setPrivate("g1", "u1", "weight", true);
  await routines.tick();
  assert.equal(dms.length, 1);
  assert.match(dms[0]!.content, /Weight check-in/);
  await routines.tick();
  assert.equal(dms.length, 1, "asked once");

  // A time just past (a later one would mean last night, and log on yesterday).
  const past = new Date(Math.max(Date.now() - 60_000, Date.parse(`${today}T00:00:00Z`)));
  const h = past.getUTCHours();
  const clock = `${h % 12 || 12}:${String(past.getUTCMinutes()).padStart(2, "0")}${h < 12 ? "am" : "pm"}`;
  const reply = dm(`182.4 at ${clock}`, dms[0]!.id);
  assert.equal(await routines.onDirectMessage(reply.m, guild), true);
  assert.match(reply.replies[0]!, /182\.4 lb/);
  assert.match(reply.replies[0]!, /weighed in <t:\d+:t>/);
  assert.match(dms[0]!.edits[0]!, /✅ \*\*Weight\*\* logged/);
  assert.equal(routines.checkins.loggedOn("g1", "u1", "weight", today), true);
});

test("log before the question comes, and Dodo doesn't message you that day", async () => {
  const { dms, routines, guild } = pretendDiscord();
  const today = localClock("UTC").date;
  routines.checkins.setOn("g1", "u1", tr("weight"), true, today);
  routines.checkins.setAskAt("g1", "u1", "weight", "23:59");
  routines.checkins.setPrivate("g1", "u1", "weight", true);
  const early = dm("weight 181.8");
  assert.equal(await routines.onDirectMessage(early.m, guild), true);
  routines.checkins.setAskAt("g1", "u1", "weight", "00:00"); // now it's "time"
  await routines.tick();
  assert.equal(dms.length, 0);
});

test("a normal DM isn't mistaken for a check-in", async () => {
  const { routines, guild } = pretendDiscord();
  const today = localClock("UTC").date;
  routines.checkins.setOn("g1", "u1", tr("weight"), true, today);
  assert.equal(await routines.onDirectMessage(dm("weight loss tips?").m, guild), false);
  assert.equal(await routines.onDirectMessage(dm("what did I save about pasta").m, guild), false);
});

test("one-tap answers: numbers around your last one, 1-10, sensible defaults", () => {
  assert.deepEqual(quickValues(tr("weight"), { value: 182.4, unit: "lb" }), [181.6, 181.8, 182, 182.2, 182.4, 182.6, 182.8, 183, 183.2]);
  assert.deepEqual(quickValues(tr("weight"), { value: 82.5, unit: "kg" }).slice(0, 2), [82.1, 82.2], "kg steps by 0.1");
  assert.deepEqual(quickValues(tr("weight"), null), [], "no first weigh-in yet: type it once");
  assert.deepEqual(quickValues(tr("sleep"), null), [5.5, 6, 6.5, 7, 7.5, 8, 8.5, 9, 9.5]);
  assert.deepEqual(quickValues(tr("water"), { value: 2, unit: "cups" }), [0, 1, 2, 3, 4, 5, 6], "never below zero");
  assert.deepEqual(quickValues(tr("mood"), null), [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
  assert.deepEqual(quickValues(tr("meds"), null), []);
  assert.equal(quickStep("steps", 8000), 500);
  assert.equal(quickStep("pages", 30), 2);
  assert.equal(agoLabel(0), "Just now");
  assert.equal(agoLabel(120), "2 hours ago");
});

test("recent written answers come back newest first, once each", () => {
  const logs = [
    { id: 1, text: "ran 2 miles", logged_at: 1 },
    { id: 2, text: "Gym, legs", logged_at: 2 },
    { id: 3, text: "ran 2 miles", logged_at: 3 },
    { id: 4, text: null, logged_at: 4 },
  ];
  assert.deepEqual(recentAnswers(logs), [{ id: 3, text: "ran 2 miles" }, { id: 2, text: "Gym, legs" }]);
});

type J = { custom_id?: string; label?: string; components?: J[]; options?: unknown[] };
const buttonsOf = (rows: { toJSON(): unknown }[]) => rows.flatMap((r) => (r.toJSON() as J).components ?? []);

test("every check-in's question fits Discord: 5 rows, 5 per row, 80-char labels, 100-char ids", () => {
  const { routines } = pretendDiscord();
  const today = localClock("UTC").date;
  for (const t of BUILTIN_TRACKERS) {
    routines.checkins.log({ guild_id: "g1", user_id: "u1", tracker_id: t.id, day: today, value: t.kind === "text" ? null : 7, text: t.kind === "text" ? "x".repeat(300) : null, unit: t.unit, taken_at: null, logged_at: Date.now(), source: "dm" });
    const view = routines.askView("g1", "u1", t);
    assert.ok(view.components.length <= 5, t.id);
    for (const r of view.components) {
      const parts = (r.toJSON() as J).components ?? [];
      assert.ok(parts.length <= 5, `${t.id} row too wide`);
      for (const b of parts) {
        assert.ok((b.custom_id ?? "").length <= 100, `${t.id} id`);
        assert.ok((b.label ?? "").length <= 80, `${t.id} label`);
      }
    }
    assert.ok(view.content.length <= 2000);
  }
});

test("one tap logs your weight: tap the number, tap when, and the question turns into the log", async () => {
  const { dms, routines, guild } = pretendDiscord();
  const today = localClock("UTC").date;
  routines.checkins.setOn("g1", "u1", tr("weight"), true, today);
  routines.checkins.setPrivate("g1", "u1", "weight", true);
  routines.checkins.log({ guild_id: "g1", user_id: "u1", tracker_id: "weight", day: addDays(today, -2), value: 182.4, text: null, unit: "lb", taken_at: null, logged_at: 1, source: "dm" });
  routines.checkins.setAskAt("g1", "u1", "weight", "00:00");
  await routines.tick();
  const ask = dms[0]!;
  assert.match(ask.content, /Tap your answer, then when/);
  const ids = buttonsOf(ask.components).map((b) => b.custom_id);
  assert.ok(ids.includes("ck:v:g1:weight:182.4"), "the last weight is a button");
  assert.ok(ids.includes("ck:v:g1:weight:182"), "and nearby ones");

  const updates: { content?: string; components?: { toJSON(): unknown }[] }[] = [];
  const tap = (customId: string) =>
    ({
      customId,
      user: { id: "u1" },
      message: { id: ask.id },
      isButton: () => true,
      isModalSubmit: () => false,
      inGuild: () => false,
      update: async (p: { content?: string; components?: { toJSON(): unknown }[] }) => void updates.push(p),
      deferUpdate: async () => {},
      reply: async () => {},
    }) as unknown as import("discord.js").ButtonInteraction;
  void guild;
  await routines.onButton(tap("ck:v:g1:weight:182"));
  assert.match(updates[0]!.content!, /182 lb\*\*\. When did you weigh in\?/);
  const timeIds = buttonsOf(updates[0]!.components!).map((b) => b.custom_id);
  assert.deepEqual(timeIds.slice(0, 4), ["ck:at:g1:weight:182:0", "ck:at:g1:weight:182:30", "ck:at:g1:weight:182:60", "ck:at:g1:weight:182:120"]);

  const before = Date.now();
  await routines.onButton(tap("ck:at:g1:weight:182:30"));
  const logs = routines.checkins.logs("g1", "u1", "weight", today);
  const last = logs[logs.length - 1]!;
  assert.equal(last.value, 182);
  assert.equal(last.unit, "lb");
  assert.ok(Math.abs(last.taken_at! - (before - 30 * 60_000)) < 2 * 60_000, "taken about 30 minutes ago");
  assert.match(ask.edits[0]!, /✅ \*\*Weight\*\* logged · ⚖️ \*\*182 lb\*\*/);
});

test("meds is Yes / Not today, and Not today logs without asking when", async () => {
  const { routines } = pretendDiscord();
  const view = routines.askView("g1", "u1", tr("meds"));
  const ids = buttonsOf(view.components).map((b) => b.custom_id);
  assert.ok(ids.includes("ck:v:g1:meds:1") && ids.includes("ck:v:g1:meds:0"));
  const journal = buttonsOf(routines.askView("g1", "u1", tr("journal")).components).map((b) => b.custom_id);
  assert.ok(!journal.some((id) => id?.startsWith("ck:rep:")), "diary lines aren't repeated back as buttons");
});
