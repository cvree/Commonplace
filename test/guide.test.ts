import { test } from "node:test";
import assert from "node:assert/strict";
import {
  CHAPTERS,
  chapterDone,
  chaptersFor,
  guideMenu,
  guideModal,
  guideView,
  markDone,
  neighbour,
  parseDuration,
  parseGid,
  parseRemindWhen,
  screenStepView,
  type GuideContext,
  type GuideProgress,
} from "../src/guide.js";

const TZ = "America/Los_Angeles";
// Wednesday, Dec 16 2026, 10:00 in Los Angeles.
const NOW = Date.parse("2026-12-16T10:00:00-08:00");

function ctx(over: Partial<GuideContext> = {}): GuideContext {
  return {
    guildId: "123456789012345678",
    ids: new Map([["inbox", "111"], ["ask", "222"], ["today", "333"]]),
    admin: false,
    inServer: true,
    presenceOn: true,
    calendarReady: true,
    robotEmail: "dodo@robot.iam.gserviceaccount.com",
    morningHour: 8,
    eveningHour: 21,
    lifeOn: false,
    habitsOn: 0,
    checkinsWhere: null,
    nextSetup: null,
    birthdays: 0,
    gamesOn: false,
    gameLimitMin: 0,
    screenOn: false,
    screenGoalMin: 0,
    calendarOn: false,
    printAuto: null,
    welcomeMade: false,
    ...over,
  };
}
const fresh: GuideProgress = { at: "hello", done: [] };

type Json = { components?: Json[]; custom_id?: string; label?: string; url?: string; disabled?: boolean; options?: unknown[] };
function allComponents(view: { components: { toJSON(): unknown }[] }): Json[] {
  return view.components.flatMap((r) => (r.toJSON() as Json).components ?? []);
}

test("every chapter fits Discord's limits: 2000 characters, 5 rows, 5 buttons, 100-character ids", () => {
  const variants = [
    ctx(),
    ctx({ admin: true, lifeOn: true, habitsOn: 3, checkinsWhere: "dm", nextSetup: { id: "hydration", name: "Hydration", emoji: "💧" }, gamesOn: true, gameLimitMin: 120, screenOn: true, screenGoalMin: 180, calendarOn: true, printAuto: "evening", birthdays: 4, welcomeMade: true }),
    ctx({ presenceOn: false, calendarReady: false, inServer: false, admin: true }),
  ];
  for (const c of variants) {
    for (const ch of chaptersFor(c)) {
      const v = guideView(ch, c, fresh, "a note");
      assert.ok(v.content.length <= 2000, `${ch} is ${v.content.length} chars`);
      assert.ok(v.components.length <= 5, `${ch} has ${v.components.length} rows`);
      for (const r of v.components) assert.ok(((r.toJSON() as Json).components ?? []).length <= 5);
      for (const b of allComponents(v)) {
        if (b.custom_id) assert.ok(b.custom_id.length <= 100, b.custom_id);
        if (b.label) assert.ok(b.label.length <= 80);
      }
      assert.match(v.content, /a note/);
    }
  }
  assert.ok(guideMenu(variants[1]!, fresh).components.length <= 5);
});

test("buttons carry the server, so the guide works from a DM", () => {
  const v = guideView("games", ctx(), fresh);
  const ids = allComponents(v).map((b) => b.custom_id).filter(Boolean) as string[];
  assert.ok(ids.includes("gd:do:123456789012345678:games:on"));
  assert.deepEqual(parseGid("gd:do:123456789012345678:games:on"), { action: "do", guildId: "123456789012345678", a: "games", b: "on" });
});

test("the server chapter is only for people who can manage channels", () => {
  assert.ok(!chaptersFor(ctx()).includes("server"));
  assert.ok(chaptersFor(ctx({ admin: true })).includes("server"));
  assert.equal(neighbour("privacy", ctx(), 1), "done");
  assert.equal(neighbour("privacy", ctx({ admin: true }), 1), "server");
  assert.equal(neighbour("hello", ctx(), -1), "hello");
  assert.equal(chaptersFor(ctx({ admin: true })).length, CHAPTERS.length);
});

test("navigation: Back goes one step back; setup steps say Skip until done, then Next", () => {
  const back = allComponents(guideView("save", ctx(), fresh)).find((b) => b.label === "Back");
  assert.equal(back?.custom_id, "gd:go:123456789012345678:hello");
  const labels = (c: GuideContext) => allComponents(guideView("games", c, fresh)).map((b) => b.label);
  assert.ok(labels(ctx()).includes("Skip for now"));
  assert.ok(labels(ctx({ gamesOn: true })).includes("Next"));
  for (const want of ["All steps", "Finish later"]) assert.ok(labels(ctx()).includes(want));
});

test("it offers to pick up where you left off", () => {
  const v = guideView("hello", ctx(), { at: "screen", done: ["save"] });
  const labels = allComponents(v).map((b) => b.label);
  assert.ok(labels.includes("Pick up at: Phone screen time"));
  assert.ok(!allComponents(guideView("hello", ctx(), fresh)).some((b) => b.label?.startsWith("Pick up")));
});

test("what's already set up counts as done, even if done outside the guide", () => {
  const c = ctx({ gamesOn: true });
  assert.ok(chapterDone("games", c, fresh));
  assert.ok(!chapterDone("screen", c, fresh));
  assert.ok(chapterDone("save", c, markDone(fresh, "save")));
  assert.match(guideView("games", c, fresh).content, /Game time is on/);
  const done = guideView("done", c, markDone(fresh, "save")).content;
  assert.match(done, /✅ 🎮 Game time/);
  assert.match(done, /✅ 📥 Saving things/);
  assert.match(done, /➖ 📱 Phone screen time/);
});

test("check-ins: start buttons first, then where they go and the next habit to set up", () => {
  const before = allComponents(guideView("checkins", ctx(), fresh)).map((b) => b.label);
  assert.deepEqual(before.slice(0, 3), ["Start with 3", "12 basics", "All 52"]);
  const after = guideView("checkins", ctx({ lifeOn: true, habitsOn: 3, checkinsWhere: "today", nextSetup: { id: "hydration", name: "Hydration", emoji: "💧" } }), fresh);
  const ids = allComponents(after).map((b) => b.custom_id);
  assert.ok(ids.includes("gd:do:123456789012345678:habit:hydration"));
  assert.ok(ids.includes("gd:do:123456789012345678:where:dm"));
});

test("game time warns when Presence Intent is off; calendar shows the robot address", () => {
  assert.match(guideView("games", ctx({ presenceOn: false }), fresh).content, /Presence Intent/);
  assert.doesNotMatch(guideView("games", ctx(), fresh).content, /Presence Intent/);
  assert.match(guideView("calendar", ctx(), fresh).content, /dodo@robot\.iam\.gserviceaccount\.com/);
  assert.match(guideView("calendar", ctx({ calendarReady: false }), fresh).content, /isn't switched on/);
});

test("screen time phone steps walk forward and end back at the chapter", () => {
  const first = allComponents(screenStepView("iphone", 0, ctx())).map((b) => b.custom_id);
  assert.ok(first.includes("gd:go:123456789012345678:screen"));
  assert.ok(first.includes("gd:scr:123456789012345678:iphone:1"));
  const last = screenStepView("android", 99, ctx());
  assert.match(last.content, /step 5 of 5/);
  assert.ok(allComponents(last).some((b) => b.label === "Got it" && b.custom_id === "gd:go:123456789012345678:screen"));
});

test("guide forms carry the server", () => {
  assert.equal((guideModal("remind", "G1").toJSON() as { custom_id: string }).custom_id, "gd:form:G1:remind");
});

test("reminder times people type", () => {
  assert.equal(parseRemindWhen("in 2 hours", TZ, NOW), NOW + 2 * 3_600_000);
  assert.equal(parseRemindWhen("in 20 min", TZ, NOW), NOW + 20 * 60_000);
  assert.equal(parseRemindWhen("in an hour", TZ, NOW), NOW + 3_600_000);
  assert.equal(parseRemindWhen("6pm", TZ, NOW), Date.parse("2026-12-16T18:00:00-08:00"));
  assert.equal(parseRemindWhen("6", TZ, NOW), Date.parse("2026-12-16T18:00:00-08:00"));
  assert.equal(parseRemindWhen("9am", TZ, NOW), Date.parse("2026-12-17T09:00:00-08:00")); // already passed today
  assert.equal(parseRemindWhen("tomorrow 9:30am", TZ, NOW), Date.parse("2026-12-17T09:30:00-08:00"));
  assert.equal(parseRemindWhen("tomorrow", TZ, NOW), Date.parse("2026-12-17T09:00:00-08:00"));
  assert.equal(parseRemindWhen("tonight", TZ, NOW), Date.parse("2026-12-16T20:00:00-08:00"));
  assert.equal(parseRemindWhen("tonight at 10", TZ, NOW), Date.parse("2026-12-16T22:00:00-08:00"));
  assert.equal(parseRemindWhen("someday", TZ, NOW), null);
  assert.equal(parseRemindWhen("", TZ, NOW), null);
});

test("screen time goals people type", () => {
  assert.equal(parseDuration("3h"), 180);
  assert.equal(parseDuration("2h 30m"), 150);
  assert.equal(parseDuration("90m"), 90);
  assert.equal(parseDuration("2.5"), 150);
  assert.equal(parseDuration("2:15"), 135);
  assert.equal(parseDuration("lots"), null);
});
