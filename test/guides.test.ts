import { test } from "node:test";
import assert from "node:assert/strict";
import { SYSTEMS } from "../src/life/systems.js";
import { digestFor, needsSetup, nextSuggestion, setupQueue, type LogRow, type UserSystemState } from "../src/life/schedule.js";
import { renderDigest, type DigestRecord } from "../src/life/ui.js";
import {
  ASK_LABEL,
  GUIDES,
  askModal,
  billChecklist,
  guideFor,
  guidePath,
  localTime,
  nextDaily,
  nextMonthly,
  parseBills,
  parseBirthdayLines,
  parseTime,
  renderWalkthrough,
  type Ask,
} from "../src/life/guides.js";
import { Dodo } from "../src/bot.js";
import type { Config } from "../src/config.js";
import { FakeBrain, freshStore } from "./helpers.js";

const UID = "123456789012345678";

function checkView(view: ReturnType<typeof renderWalkthrough>, where: string) {
  assert.ok(view.content.length <= 2000, `${where}: text fits`);
  assert.ok(view.components.length <= 5, `${where}: at most 5 rows`);
  for (const row of view.components) {
    const json = row.toJSON();
    assert.ok(json.components.length >= 1 && json.components.length <= 5, `${where}: 1-5 buttons a row`);
    for (const b of json.components as { custom_id?: string; url?: string; label?: string }[]) {
      assert.ok(b.custom_id || b.url, `${where}: every button does something`);
      assert.ok((b.custom_id ?? "").length <= 100, `${where}: id fits Discord`);
      assert.ok((b.label ?? "").length <= 80, `${where}: label fits Discord`);
    }
  }
}

test("every system has a walkthrough, and every screen on every path fits Discord", () => {
  for (const s of SYSTEMS) {
    const g = guideFor(s);
    assert.ok(g.steps.length >= 1, `${s.name} has steps`);
    const forks = g.steps.filter((st) => st.choose);
    assert.ok(forks.length <= 1, `${s.name}: at most one fork`);
    if (forks.length) {
      assert.equal(g.steps.at(-1), forks[0], `${s.name}: the fork is the last shared step`);
      for (const o of forks[0]!.choose!) assert.ok(g.paths?.[o.id]?.length, `${s.name}: "${o.label}" leads somewhere`);
    }
    const choices = forks.length ? forks[0]!.choose!.map((o) => o.id) : [null];
    for (const c of [null, ...choices]) {
      const path = guidePath(g, c);
      for (let i = 0; i < path.length; i++) checkView(renderWalkthrough(s, UID, i, c, { vars: { bills: "☐ Rent", inner: "Mom", dates: "• Picnic" } }), `${s.name} step ${i + 1} (${c ?? "no pick"})`);
    }
  }
});

test("all 52 systems have a hand-written walkthrough; anything new falls back to one screen per step", () => {
  assert.deepEqual(SYSTEMS.filter((x) => !GUIDES[x.id]).map((x) => x.name), []);
  const made = { ...SYSTEMS[0]!, id: "brand-new", steps: ["One", "Two", "Three"] };
  assert.equal(guidePath(guideFor(made), null).length, 3);
  for (const id of Object.keys(GUIDES)) assert.ok(SYSTEMS.some((x) => x.id === id), `${id} is a real system`);
});

test("a fork waits for a pick, then continues down that path", () => {
  const s = SYSTEMS.find((x) => x.id === "password-manager")!;
  const first = renderWalkthrough(s, UID, 0, null);
  assert.match(first.content, /· step 1\n/);
  assert.doesNotMatch(first.content, / of \d/); // the total depends on the pick
  const ids = first.components.flatMap((r) => (r.toJSON().components as { custom_id?: string }[]).map((b) => b.custom_id ?? ""));
  assert.ok(ids.includes(`life:gc:${UID}:password-manager:0:bitwarden`));
  const next = ids.find((x) => x.startsWith("life:gn:") && x.includes(":1:"));
  assert.ok(next, "there is a next button");
  const nextBtn = first.components.flatMap((r) => r.toJSON().components as { custom_id?: string; disabled?: boolean }[]).find((b) => b.custom_id === next)!;
  assert.equal(nextBtn.disabled, true, "can't skip past the fork");

  const bw = renderWalkthrough(s, UID, 1, "bitwarden");
  assert.match(bw.content, /Install it/);
  assert.match(bw.content, /step 2 of 7/);
  assert.ok(bw.components.some((r) => (r.toJSON().components as { url?: string }[]).some((b) => b.url === "https://bitwarden.com/download/")));
  const end = renderWalkthrough(s, UID, 6, "bitwarden");
  assert.ok(end.components.some((r) => (r.toJSON().components as { custom_id?: string }[]).some((b) => b.custom_id === `life:gd:${UID}:password-manager:fin`)));
});

test("lines with what you typed show it, or drop out if there's nothing yet", () => {
  const s = SYSTEMS.find((x) => x.id === "bill-autopay")!;
  assert.doesNotMatch(renderWalkthrough(s, UID, 1, null).content, /\{bills\}/);
  assert.match(renderWalkthrough(s, UID, 1, null, { vars: { bills: billChecklist(parseBills("Rent - 1st\nPhone 15")) } }).content, /☐ Rent \(due the 1st\)\n☐ Phone \(due the 15th\)/);
});

test("a form screen has a ✍️ button that opens a form", () => {
  const s = SYSTEMS.find((x) => x.id === "birthday-reminders")!;
  const v = renderWalkthrough(s, UID, 0, null);
  assert.ok(v.components.some((r) => (r.toJSON().components as { custom_id?: string }[]).some((b) => b.custom_id === `life:ga:${UID}:birthday-reminders:0:-`)));
  for (const ask of Object.keys(ASK_LABEL) as Ask[]) {
    const m = askModal(ask, `life:m:${UID}:birthday-reminders:0:-`).toJSON();
    assert.ok(m.title.length <= 45 && m.components.length >= 1, `${ask} form is valid`);
  }
});

test("birthdays typed in a list, in the ways people write them", () => {
  const { ok, bad } = parseBirthdayLines("Mom - March 3\nSam: 7/14\nGrandpa Oct 22nd\n- Aunt Jo, 12-25\nDad's birthday is June 9\nsomeone sometime");
  assert.deepEqual(ok, [
    { name: "Mom", month: 3, day: 3 },
    { name: "Sam", month: 7, day: 14 },
    { name: "Grandpa", month: 10, day: 22 },
    { name: "Aunt Jo", month: 12, day: 25 },
    { name: "Dad", month: 6, day: 9 },
  ]);
  assert.deepEqual(bad, ["someone sometime"]);
});

test("bills, times, and when reminders land", () => {
  assert.deepEqual(parseBills("Rent - 1st\nCar insurance 22nd\nNetflix"), [
    { name: "Rent", day: 1 },
    { name: "Car insurance", day: 22 },
    { name: "Netflix", day: null },
  ]);
  assert.deepEqual(parseTime("9am"), { hour: 9, minute: 0 });
  assert.deepEqual(parseTime("7:30 pm"), { hour: 19, minute: 30 });
  assert.deepEqual(parseTime("12am"), { hour: 0, minute: 0 });
  assert.deepEqual(parseTime("22:15"), { hour: 22, minute: 15 });
  assert.deepEqual(parseTime("11", true), { hour: 11, minute: 0 });
  assert.deepEqual(parseTime("6", true), { hour: 18, minute: 0 });
  assert.equal(parseTime("soon"), null);
  assert.equal(parseTime("13pm"), null);

  const la = "America/Los_Angeles";
  assert.equal(new Date(localTime(la, "2026-12-16", 9, 0)).toISOString(), "2026-12-16T17:00:00.000Z");
  assert.equal(new Date(localTime(la, "2026-07-01", 9, 0)).toISOString(), "2026-07-01T16:00:00.000Z");
  // Wednesday 10am LA: 9am focus time already passed, so tomorrow.
  const now = Date.parse("2026-12-16T18:00:00Z");
  assert.equal(new Date(nextDaily(la, "2026-12-16", now, 9, 0)).toISOString(), "2026-12-17T17:00:00.000Z");
  // Friday after 9am, weekdays only: Monday.
  const fri = Date.parse("2026-12-18T18:00:00Z");
  assert.equal(new Date(nextDaily(la, "2026-12-18", fri, 9, 0, true)).toISOString(), "2026-12-21T17:00:00.000Z");
  assert.equal(new Date(nextMonthly("UTC", "2026-12-16", now, 1, 8, 0)).toISOString(), "2027-01-01T08:00:00.000Z");
  assert.equal(new Date(nextMonthly("UTC", "2026-12-16", now, 20, 8, 0)).toISOString(), "2026-12-20T08:00:00.000Z");
});

test("setup items in a check-in open a walkthrough instead of a bare checkbox", () => {
  const states = new Map<string, UserSystemState>(SYSTEMS.map((s) => [s.id, { on: Boolean(s.basic), lastHandled: null }]));
  const d = digestFor("morning", states, "2026-12-16", "2026-12-16");
  const rec: DigestRecord = { guild: "g", uid: UID, mention: true, name: "Sam", day: "2026-12-16", slot: "morning", habits: d.habits.map((s) => s.id), due: d.due.map((s) => s.id), setup: d.setup.map((s) => s.id) };
  const view = renderDigest(rec, new Set(), new Set());
  const buttons = view.components.flatMap((r) => r.toJSON().components as { custom_id?: string; label?: string }[]);
  const setup = buttons.find((b) => b.custom_id === `life:g:${UID}:birthday-reminders`);
  assert.ok(setup, "Birthday Reminders opens its walkthrough");
  assert.equal(setup!.label, "Set up Birthday Reminders");
  assert.match(view.content, /walk you through it/);
  // Done setups go green and stop opening the walkthrough.
  const doneView = renderDigest(rec, new Set(["birthday-reminders"]), new Set());
  const doneBtn = doneView.components.flatMap((r) => r.toJSON().components as { custom_id?: string; disabled?: boolean }[]).find((b) => b.custom_id === `life:g:${UID}:birthday-reminders`)!;
  assert.equal(doneBtn.disabled, true);
});

test("tapping Start twice (or Start during check-in time) redraws one check-in instead of posting another", async () => {
  const store = freshStore();
  const config = { timezone: "UTC", morningHour: 8, eveningHour: 20 } as unknown as Config;
  const bot = new Dodo(config, store, new FakeBrain(() => "{}"));
  const day = "2026-12-16";
  store.setLifeUser("g", UID, "Sam", day);
  for (const s of SYSTEMS) store.setSystemOn("g", UID, s.id, true);

  const sent: { id: string; content: string }[] = [];
  const edits: string[] = [];
  const messages = new Map<string, { id: string; channelId: string; edit: (v: { content: string }) => Promise<void> }>();
  const channel = {
    isSendable: () => true,
    send: async (v: { content: string }) => {
      const id = `m${sent.length + 1}`;
      sent.push({ id, content: v.content });
      const msg = { id, channelId: "today-ch", edit: async (e: { content: string }) => void edits.push(e.content) };
      messages.set(id, msg);
      return msg;
    },
  };
  const b = bot as unknown as Record<string, unknown>;
  b.namedChannel = () => "today-ch";
  b.fetchMessage = async (_c: string, id: string) => messages.get(id) ?? null;
  (b.client as { channels: { cache: { get: unknown } } }).channels.cache.get = () => channel;
  const guild = { id: "g", members: { cache: { get: () => ({ displayName: "Sam", send: channel.send }) } } };
  const post = (b.postDigest as (g: unknown, u: string, s: string, d: string) => Promise<void>).bind(bot);

  await post(guild, UID, "morning", day);
  // Now switch to the 12 basics, like tapping the other Start button.
  for (const s of SYSTEMS) store.setSystemOn("g", UID, s.id, Boolean(s.basic));
  await post(guild, UID, "morning", day);
  await Promise.all([post(guild, UID, "morning", day), post(guild, UID, "morning", day)]);

  assert.equal(sent.length, 1, "only one Morning message was posted");
  assert.ok(edits.length >= 1, "the existing one was redrawn");
  assert.match(edits[0]!, /Gift Ideas List/);
  assert.doesNotMatch(edits[0]!, /Focus Blocker/);
  // The evening one is separate.
  await post(guild, UID, "evening", day);
  assert.equal(sent.length, 2);
  await bot["client"].destroy();
});

test("new habits ask to be set up first; once set up (or used) they're a one-tap checkbox", () => {
  const states = new Map<string, UserSystemState>(SYSTEMS.map((s) => [s.id, { on: Boolean(s.basic), lastHandled: null }]));
  const d = digestFor("morning", states, "2026-12-16", "2026-12-16");
  const rec: DigestRecord = { guild: "g", uid: UID, mention: false, name: "Sam", day: "2026-12-16", slot: "morning", habits: d.habits.map((s) => s.id), due: [], setup: [] };
  const fresh = new Set(rec.habits.filter((id) => needsSetup(SYSTEMS.find((s) => s.id === id)!, states.get(id), new Set(["hydration"]))));
  assert.deepEqual([...fresh], ["minimum-workout"]);
  const view = renderDigest(rec, new Set(), new Set(), fresh);
  const btns = view.components.flatMap((r) => r.toJSON().components as { custom_id?: string; label?: string }[]);
  assert.ok(btns.some((b) => b.custom_id === `life:g:${UID}:minimum-workout` && b.label === "Set up Workout"));
  assert.ok(btns.some((b) => b.custom_id === `life:d:${UID}:hydration:2026-12-16`));
  assert.match(view.content, /Minimum Viable Workout 🆕/);
  // Someone who already checked it off before isn't asked again.
  assert.equal(needsSetup(SYSTEMS.find((s) => s.id === "minimum-workout")!, { on: true, lastHandled: "2026-12-10" }, new Set()), false);
});

test("run-as-you-go systems queue for setup until they're set up or used", () => {
  const states = new Map<string, UserSystemState>(SYSTEMS.map((s) => [s.id, { on: s.id === "gift-ideas-list" || s.id === "password-manager", lastHandled: null }]));
  assert.deepEqual(setupQueue(states).map((s) => s.id), ["password-manager"]);
  assert.deepEqual(setupQueue(states, new Set()).map((s) => s.id), ["password-manager", "gift-ideas-list"]);
  assert.deepEqual(setupQueue(states, new Set(["gift-ideas-list"])).map((s) => s.id), ["password-manager"]);
});

test("one new system is suggested a week at a time, once current habits stick", () => {
  const small = new Set(["hydration", "minimum-workout", "home-reset"]);
  const states = new Map<string, UserSystemState>(SYSTEMS.map((s) => [s.id, { on: small.has(s.id), lastHandled: null }]));
  const logs = (days: number): LogRow[] => {
    const out: LogRow[] = [];
    for (let i = 0; i < days; i++) for (const id of small) out.push({ system_id: id, day: `2026-12-${String(16 - i).padStart(2, "0")}`, result: "done" });
    return out;
  };
  assert.equal(nextSuggestion(states, logs(7), "2026-12-16", "2026-12-14", null), null, "too soon after starting");
  assert.equal(nextSuggestion(states, logs(2), "2026-12-16", "2026-12-01", null), null, "not sticking yet");
  const pick = nextSuggestion(states, logs(7), "2026-12-16", "2026-12-01", null);
  assert.equal(pick?.id, "birthday-reminders", "basics come first");
  assert.equal(nextSuggestion(states, logs(7), "2026-12-16", "2026-12-01", "2026-12-12"), null, "once a week at most");
  const view = renderDigest({ guild: "g", uid: UID, mention: false, name: "Sam", day: "2026-12-16", slot: "morning", habits: [], due: [], setup: [], suggest: pick!.id }, new Set(), new Set());
  assert.match(view.content, /Ready for one more\? 🎂 \*\*Birthday Reminders\*\*/);
  const ids = view.components.flatMap((r) => (r.toJSON().components as { custom_id?: string }[]).map((b) => b.custom_id));
  assert.ok(ids.includes(`life:add:${UID}:birthday-reminders`) && ids.includes(`life:no:${UID}`));
});

test("time-only setup forms get a one-tap time menu next to the form", async () => {
  const { TIME_PICKS } = await import("../src/life/guides.js");
  for (const [ask, picks] of Object.entries(TIME_PICKS)) {
    assert.ok(picks!.length >= 2 && picks!.length <= 25, ask);
    for (const p of picks!) assert.match(p, /^\d{2}:\d{2}$/);
  }
  let found = 0;
  for (const s of SYSTEMS) {
    for (const c of [null, ...(guideFor(s).steps.at(-1)?.choose?.map((o) => o.id) ?? [])]) {
      const path = guidePath(guideFor(s), c);
      path.forEach((st, k) => {
        if (!st.ask || !TIME_PICKS[st.ask]) return;
        const json = renderWalkthrough(s, UID, k, c).components.map((r) => r.toJSON() as { components: { type: number; custom_id?: string }[] });
        assert.ok(json.some((r) => r.components.some((x) => x.type === 3 && x.custom_id?.startsWith("life:ts:"))), `${s.name} step ${k + 1}`);
        found++;
      });
    }
  }
  assert.ok(found >= 3, "bedtime, focus time and a daily reminder all have one");
});
