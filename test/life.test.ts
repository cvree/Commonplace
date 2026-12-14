import { test } from "node:test";
import assert from "node:assert/strict";
import { AREAS, COLLECTIONS } from "../src/collections.js";
import { SYSTEMS, findSystem, playbook } from "../src/life/systems.js";
import { addDays, digestFor, isDue, periodStart, scorecard, setupQueue, streak, weekdayOf, type UserSystemState } from "../src/life/schedule.js";
import { parseBirthday, renderDigest, upcomingBirthdays, packingList, type DigestRecord } from "../src/life/ui.js";
import { nextRepeat } from "../src/time.js";
import { planFor, type TriageItem } from "../src/triage.js";
import { Store } from "../src/db.js";

const all = (on = true, lastHandled: string | null = null) => new Map<string, UserSystemState>(SYSTEMS.map((s) => [s.id, { on, lastHandled }]));
const sys = (id: string) => SYSTEMS.find((s) => s.id === id)!;

test("the catalog has all 52 systems, in order, each with a home and a rhythm", () => {
  assert.equal(SYSTEMS.length, 52);
  assert.deepEqual(SYSTEMS.map((s) => s.n), Array.from({ length: 52 }, (_, i) => i + 1));
  assert.equal(new Set(SYSTEMS.map((s) => s.id)).size, 52);
  const areas = new Set(AREAS.filter((a) => a.chartName).map((a) => a.key));
  for (const s of SYSTEMS) {
    assert.ok(areas.has(s.area), `${s.name} is in a chart area`);
    assert.ok(s.steps.length >= 2 && s.what.length > 10, `${s.name} explains itself`);
    if (s.cadence === "weekly") assert.ok(s.weekday !== undefined, `${s.name} has a weekday`);
    if (s.cadence === "annually") assert.ok(s.month && s.day, `${s.name} has a date`);
    if (s.cadence === "daily") assert.ok(s.slot, `${s.name} has a check-in`);
    for (const f of s.feeds ?? []) assert.ok(COLLECTIONS.some((c) => c.key === f), `${s.name} feeds a real bucket`);
  }
  // Counts per area match the chart.
  const count = (a: string) => SYSTEMS.filter((s) => s.area === a).length;
  assert.deepEqual(
    { body: count("body"), heart: count("heart"), mind: count("mind"), people: count("people"), work: count("work"), money: count("money"), home: count("home") },
    { body: 8, heart: 3, mind: 5, people: 7, work: 10, money: 9, home: 10 },
  );
  assert.equal(SYSTEMS.filter((s) => s.basic).length, 12);
});

test("every bucket belongs to a life area", () => {
  for (const c of COLLECTIONS) assert.ok(AREAS.some((a) => a.key === c.area), c.key);
});

test("systems can be found by number or name", () => {
  assert.equal(findSystem("34")?.name, "3-2-1-0 Inbox");
  assert.equal(findSystem("grayscale")?.id, "grayscale");
  assert.equal(findSystem("Friday Highlights")?.n, 38);
  assert.equal(findSystem("nope"), undefined);
  assert.match(playbook(sys("grayscale")), /Color Filters/);
});

test("rounds start on the right day", () => {
  // 2026-12-14 is a Monday.
  assert.equal(weekdayOf("2026-12-14"), 1);
  assert.equal(periodStart(sys("weekly-meal-plan"), "2026-12-14"), "2026-12-13"); // Sunday
  assert.equal(periodStart(sys("friday-highlights"), "2026-12-14"), "2026-12-11"); // last Friday
  assert.equal(periodStart(sys("life-dinner"), "2026-12-14"), "2026-12-01");
  assert.equal(periodStart(sys("inner-circle"), "2026-12-14"), "2026-11-15");
  assert.equal(periodStart(sys("credit-check"), "2026-12-14"), "2026-10-15");
  assert.equal(periodStart(sys("credit-check"), "2027-01-15"), "2027-01-15");
  assert.equal(periodStart(sys("capsule-wardrobe"), "2026-12-14"), "2026-12-01");
  assert.equal(periodStart(sys("health-appointments"), "2026-12-14"), "2026-01-10");
  assert.equal(periodStart(sys("password-manager"), "2026-12-14"), null);
});

test("what's due: dailies every day, weeklies on their day until done, setups through the queue", () => {
  const start = "2026-12-13";
  assert.ok(isDue(sys("hydration"), { on: true, lastHandled: "2026-12-13" }, "2026-12-14", start));
  assert.ok(!isDue(sys("hydration"), { on: true, lastHandled: "2026-12-14" }, "2026-12-14", start));
  assert.ok(!isDue(sys("hydration"), { on: false, lastHandled: null }, "2026-12-14", start));
  // Weekly Meal Plan (Sundays): started Sunday, not done → still due Monday; done Sunday → not due.
  assert.ok(isDue(sys("weekly-meal-plan"), { on: true, lastHandled: null }, "2026-12-14", start));
  assert.ok(!isDue(sys("weekly-meal-plan"), { on: true, lastHandled: "2026-12-13" }, "2026-12-14", start));
  // Started on a Wednesday: the first round is next Sunday.
  assert.ok(!isDue(sys("weekly-meal-plan"), { on: true, lastHandled: null }, "2026-12-16", "2026-12-16"));
  // Monthly: first time is a setup, not "due".
  assert.ok(!isDue(sys("life-dinner"), { on: true, lastHandled: null }, "2026-12-14", start));
  assert.ok(isDue(sys("life-dinner"), { on: true, lastHandled: "2026-11-20" }, "2026-12-14", start));
  assert.ok(!isDue(sys("life-dinner"), { on: true, lastHandled: "2026-12-02" }, "2026-12-14", start));
});

test("setups come two at a time, in chart order, and skipping moves on", () => {
  const states = all();
  const q = setupQueue(states).map((s) => s.n);
  assert.deepEqual(q.slice(0, 4), [1, 2, 4, 6]);
  states.set("birthday-reminders", { on: true, lastHandled: "2026-12-14" });
  states.set("password-manager", { on: true, lastHandled: "2026-12-14" });
  assert.deepEqual(setupQueue(states).slice(0, 2).map((s) => s.n), [4, 6]);
  // Every setup-first system is in the queue exactly once.
  assert.equal(setupQueue(all()).length, SYSTEMS.filter((s) => ["once", "monthly", "quarterly", "seasonal", "annually"].includes(s.cadence)).length);
});

test("morning and evening check-ins hold the right systems", () => {
  const states = all();
  const am = digestFor("morning", states, "2026-12-13", "2026-12-13"); // a Sunday
  assert.deepEqual(am.habits.map((s) => s.id), ["focus-blocker", "daily-reset", "minimum-workout", "hydration", "inbox-3210"]);
  assert.deepEqual(am.due.map((s) => s.id).sort(), ["basic-budget", "desktop-reset", "ideal-week", "weekly-meal-plan"]);
  assert.equal(am.setup.length, 2);
  const pm = digestFor("evening", states, "2026-12-13", "2026-12-13");
  assert.deepEqual(pm.habits.map((s) => s.id), ["evening-routine", "sleep-lock", "tab-management", "home-reset"]);
  assert.equal(pm.due.length + pm.setup.length, 0);
  // Basics only: no one-time setups beyond the basics.
  const basics = new Map(SYSTEMS.map((s) => [s.id, { on: Boolean(s.basic), lastHandled: null }]));
  assert.deepEqual(digestFor("morning", basics, "2026-12-13", "2026-12-13").setup.map((s) => s.id), ["birthday-reminders", "life-dinner"]);
});

test("a check-in fits Discord: at most 5 rows of buttons, short ids", () => {
  const states = all();
  const d = digestFor("morning", states, "2026-12-13", "2026-12-13");
  const rec: DigestRecord = { guild: "g", uid: "123456789012345678", mention: true, name: "Sam", day: "2026-12-13", slot: "morning", habits: d.habits.map((s) => s.id), due: d.due.map((s) => s.id), setup: d.setup.map((s) => s.id) };
  const view = renderDigest(rec, new Set(["hydration"]), new Set());
  assert.ok(view.components.length <= 5);
  for (const row of view.components) {
    const json = row.toJSON();
    assert.ok(json.components.length <= 5);
    for (const b of json.components) assert.ok(((b as { custom_id?: string }).custom_id ?? "").length <= 100);
  }
  assert.match(view.content, /^<@123456789012345678> ☀️ \*\*Morning, Sam\*\* · Sunday/);
  assert.match(view.content, /✅ ~~Hydration Autopilot~~/);
  assert.ok(view.content.length <= 2000);
});

test("streaks count back from today, and today not done yet doesn't break them", () => {
  const s = sys("hydration");
  const days = new Set(["2026-12-10", "2026-12-11", "2026-12-12", "2026-12-13"]);
  assert.equal(streak(s, days, "2026-12-14"), 4);
  days.add("2026-12-14");
  assert.equal(streak(s, days, "2026-12-14"), 5);
  assert.equal(streak(s, new Set(["2026-12-10"]), "2026-12-14"), 0);
  const w = sys("friday-highlights");
  assert.equal(streak(w, new Set(["2026-11-27", "2026-12-04", "2026-12-11"]), "2026-12-14"), 3);
});

test("the Sunday scorecard shows what's running, streaks, what's slipping, and the next setup", () => {
  const states = all();
  states.set("password-manager", { on: true, lastHandled: "2026-12-01" });
  const logs = Array.from({ length: 7 }, (_, i) => ({ system_id: "hydration", day: addDays("2026-12-14", -i), result: "done" as const }));
  const lines = scorecard("Sam", states, logs, "2026-12-14");
  assert.match(lines[0]!, /^\*\*Sam\*\*: \d+\/52 systems running · 7 check-offs this week$/);
  assert.match(lines.join("\n"), /🔥 💧 Hydration Autopilot 7d/);
  assert.match(lines.join("\n"), /🪫 Slipping: /);
  assert.match(lines.join("\n"), /➡️ Next setup: 🎂 Birthday Reminders/);
  assert.deepEqual(scorecard("Nobody", all(false), [], "2026-12-14"), []);
});

test("birthdays: plain dates parse, and upcoming ones are found (Feb 29 too)", () => {
  assert.deepEqual(parseBirthday("March 3"), { month: 3, day: 3 });
  assert.deepEqual(parseBirthday("mar 3rd"), { month: 3, day: 3 });
  assert.deepEqual(parseBirthday("3 March"), { month: 3, day: 3 });
  assert.deepEqual(parseBirthday("12/25"), { month: 12, day: 25 });
  assert.deepEqual(parseBirthday("02-29"), { month: 2, day: 29 });
  assert.equal(parseBirthday("13/40"), null);
  assert.equal(parseBirthday("someday"), null);
  const list = [
    { key: "mom", name: "Mom", month: 12, day: 21, added_by: "u1", source_message_id: null },
    { key: "leap", name: "Leap", month: 2, day: 29, added_by: "u1", source_message_id: null },
  ];
  assert.deepEqual(upcomingBirthdays(list, "2026-12-14", 7).map((x) => [x.b.name, x.inDays]), [["Mom", 7]]);
  assert.deepEqual(upcomingBirthdays(list, "2027-02-28", 0).map((x) => x.b.name), ["Leap"]);
  assert.deepEqual(upcomingBirthdays(list, "2028-02-28", 0).map((x) => x.b.name), [], "leap years keep the 29th");
});

test("yearly reminders come back a year later", () => {
  assert.equal(new Date(nextRepeat(Date.parse("2026-12-14T09:00:00Z"), "yearly")).toISOString(), "2027-12-14T09:00:00.000Z");
});

test("the packing list includes your own additions", () => {
  assert.match(packingList(["Sunglasses"]), /☐ Sunglasses/);
  assert.match(packingList([]), /☐ Phone, charger, cable/);
});

test("life data is stored per person: switches, check-offs, birthdays, layout snapshots", () => {
  const s = new Store(":memory:");
  s.setLifeUser("g", "u1", "Sam", "2026-12-13");
  s.setSystemOn("g", "u1", "hydration", true);
  s.setSystemOn("g", "u1", "grayscale", false);
  s.logSystem("g", "u1", "hydration", "2026-12-13", "done");
  s.logSystem("g", "u1", "hydration", "2026-12-14", "done");
  let st = s.lifeStates("g", "u1");
  assert.deepEqual(st.get("hydration"), { on: true, lastHandled: "2026-12-14" });
  assert.deepEqual(st.get("grayscale"), { on: false, lastHandled: null });
  s.unlogSystem("g", "u1", "hydration", "2026-12-14");
  st = s.lifeStates("g", "u1");
  assert.equal(st.get("hydration")!.lastHandled, "2026-12-13");
  assert.equal(s.lifeStates("g", "u2").size, 0, "another person's switches are separate");
  s.setLifeDigest("g", "u1", "dm");
  assert.equal(s.lifeUser("g", "u1")!.digest, "dm");

  s.setBirthday("g", "Mom", 3, 3, "u1", null);
  s.setBirthday("g", "mom", 3, 4, "u1", null); // same person, corrected
  assert.deepEqual(s.birthdays("g").map((b) => [b.name, b.month, b.day]), [["mom", 3, 4]]);

  const id = s.saveSnapshot("g", "{}");
  s.updateSnapshot(id, '{"a":1}');
  assert.equal(s.latestSnapshot("g")!.data, '{"a":1}');
  s.deleteSnapshot(id);
  assert.equal(s.latestSnapshot("g"), null);

  s.upsertChannel("c1", "g", "skin-track", "full");
  s.setChannelPlace("c1", "body", "u1");
  assert.equal(s.channels("g")[0]!.area, "body");
  assert.equal(s.channels("g")[0]!.owner_id, "u1");
});

test("older databases get the new channel columns", () => {
  // A fresh Store runs the migration; running it twice must be harmless.
  const s = new Store(":memory:");
  (s as unknown as { migrate(): void }).migrate();
  s.upsertChannel("c1", "g", "x", "full");
  assert.equal(s.channels("g")[0]!.area, null);
});

test("a birthday message still files and reacts like any other note", () => {
  const item: TriageItem = {
    id: "1", kind: "note", collection: "people", title: "Mom's birthday", summary: "", tags: [], group: "Mom", for_bot: false,
    remind_at: "", repeat: "", reminder_text: "", event_at: "", event_minutes: 60, metrics: [], birthday: "03-03",
  };
  assert.equal(planFor(item).react, "👥");
});
