import { test } from "node:test";
import assert from "node:assert/strict";
import { BUILTIN_TRACKERS, type CheckinLog } from "../src/checkins.js";
import { checkinLine, composeRecap, recapWindow, screenCallouts } from "../src/recap.js";

const tr = (id: string) => BUILTIN_TRACKERS.find((x) => x.id === id)!;
const log = (tracker: string, day: string, value: number | null, over: Partial<CheckinLog> = {}): CheckinLog => ({
  id: 0, guild_id: "g", user_id: "u", tracker_id: tracker, day, value, text: null, unit: tr(tracker).unit, taken_at: null, logged_at: Date.parse(`${day}T15:00:00Z`), source: "dm", ...over,
});
const days = (from: number, to: number) => Array.from({ length: to - from + 1 }, (_, k) => `2026-12-${String(from + k).padStart(2, "0")}`);

test("weight: first to last, change, average against last week, and days logged", () => {
  const week = days(12, 18).map((d, k) => log("weight", d, 184 - k * 0.4));
  const before = days(5, 11).map((d) => log("weight", d, 185));
  const line = checkinLine({ tr: tr("weight"), week, before });
  assert.match(line.text, /⚖️ \*\*Weight\*\*: 184 → \*\*181\.6 lb\*\* \(▼2\.4 lb\) · avg 182\.8 vs 185 last week/);
  assert.match(line.text, /7\/7 days/);
  assert.equal(line.slipped, undefined);
  assert.match(line.good!, /Weight logged 7\/7/);
});

test("a check-in you barely logged shows up under what slipped", () => {
  const line = checkinLine({ tr: tr("sleep"), week: [log("sleep", "2026-12-14", 6.5), log("sleep", "2026-12-16", 7)], before: [] });
  assert.match(line.slipped!, /Sleep: only logged 2\/7 days/);
  const none = checkinLine({ tr: tr("water"), week: [], before: [] });
  assert.match(none.text, /nothing logged/);
  assert.match(none.slipped!, /no logs this week/);
});

test("meds counts yes days and missed ones; mood averages; the journal keeps its words private", () => {
  const meds = checkinLine({ tr: tr("meds"), week: days(12, 18).map((d, k) => log("meds", d, k < 4 ? 1 : 0)), before: [] });
  assert.match(meds.text, /yes on \*\*4 of 7\*\* days · 3 "not today"/);
  assert.match(meds.slipped!, /3 days missed/);
  const mood = checkinLine({ tr: tr("mood"), week: [log("mood", "2026-12-17", 6), log("mood", "2026-12-18", 8)], before: [log("mood", "2026-12-10", 5)] });
  assert.match(mood.text, /avg \*\*7\/10\*\* · low 6, high 8 · last week 5\/10/);
  const journal = checkinLine({ tr: tr("journal"), week: [log("journal", "2026-12-18", null, { text: "a secret" })], before: [] });
  assert.doesNotMatch(journal.text, /secret/);
});

test("screen time against the goal and last week", () => {
  assert.match(screenCallouts([{ total_min: 300 }, { total_min: 280 }, { total_min: 250 }], [], 240).slipped!, /over your goal on 3 of 3 days/);
  assert.match(screenCallouts([{ total_min: 100 }, { total_min: 120 }, { total_min: 90 }, { total_min: 110 }], [], 180).good!, /Under your screen time goal/);
  assert.match(screenCallouts([{ total_min: 200 }], [{ total_min: 120 }], 0).slipped!, /up 80 min a day/);
});

test("the recap post: sections, no streaks, under 2,000 characters", () => {
  const week = days(12, 18).map((d, k) => log("weight", d, 184 - k * 0.4));
  const text = composeRecap({
    name: "cv",
    from: "2026-12-12",
    today: "2026-12-18",
    checkins: [checkinLine({ tr: tr("weight"), week, before: [] }), checkinLine({ tr: tr("water"), week: [], before: [] })],
    habits: ["3/5 systems running · 12 check-offs this week", "🪫 Slipping: Stretch (1/7)"],
    screen: "📱 **Screen time, this week: 3h a day**",
    games: "",
    footer: "note",
  });
  assert.match(text, /^📆 \*\*Weekly recap · cv\*\* · Dec 12 to Dec 18/);
  assert.match(text, /\*\*📈 Trends\*\*/);
  assert.match(text, /\*\*🧭 Habits\*\*/);
  assert.match(text, /\*\*✅ Went well\*\*\n⚖️ Weight logged 7\/7/);
  assert.match(text, /\*\*🪫 What slipped\*\*\n• 💧 Water: no logs this week/);
  assert.doesNotMatch(text, /streak|🔥/i);
  assert.ok(text.length <= 2000);
  assert.equal(composeRecap({ name: "x", from: "2026-12-12", today: "2026-12-18", checkins: [], habits: [], screen: "", games: "" }), "");
  const huge = composeRecap({ name: "x", from: "2026-12-12", today: "2026-12-18", checkins: Array.from({ length: 60 }, () => ({ text: "y".repeat(80) })), habits: [], screen: "", games: "" });
  assert.ok(huge.length <= 2000);
  assert.deepEqual(recapWindow("2026-12-18"), { from: "2026-12-12", prevFrom: "2026-12-05", prevTo: "2026-12-11" });
});
