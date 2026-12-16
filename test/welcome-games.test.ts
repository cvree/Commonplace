import { test } from "node:test";
import assert from "node:assert/strict";
import { Store } from "../src/db.js";
import { answerQuestion, linkCitations } from "../src/answer.js";
import { timeRange, startOfLocalDay, whenLabel } from "../src/when.js";
import { GameLog, MIN_SESSION_MS, STALE_MS, duration, gameSummary, playingFrom, totalsByGame } from "../src/games.js";
import { WELCOME_CHANNEL, faq, findFaq, renderChecklist, splitPost, tourStep, welcomePosts } from "../src/welcome.js";
import { defaultModeFor, HQ_CHANNELS } from "../src/collections.js";
import { FakeBrain, addMessage, freshStore } from "./helpers.js";

const TZ = "America/Los_Angeles";
// Tuesday, Dec 16 2026, 10:00 in Los Angeles.
const NOW = Date.parse("2026-12-16T10:00:00-08:00");
const MIN = 60_000;

// ---------- time words ----------

test("time words become a date range in the server's time zone", () => {
  const y = timeRange("what did I save yesterday?", TZ, NOW)!;
  assert.equal(y.label, "yesterday");
  assert.equal(y.from, Date.parse("2026-12-15T00:00:00-08:00"));
  assert.equal(y.to, Date.parse("2026-12-16T00:00:00-08:00") - 1);
  assert.equal(y.rest, "what did I save ?");

  const wk = timeRange("games last weekend", TZ, NOW)!;
  assert.equal(wk.from, Date.parse("2026-12-12T00:00:00-08:00")); // Saturday
  assert.equal(wk.to, Date.parse("2026-12-14T00:00:00-08:00") - 1);

  const lw = timeRange("last week's notes", TZ, NOW)!;
  assert.equal(lw.from, Date.parse("2026-12-07T00:00:00-08:00")); // Monday
  assert.equal(lw.to, Date.parse("2026-12-14T00:00:00-08:00") - 1);

  const oct = timeRange("reels I saved in October", TZ, NOW)!;
  assert.equal(oct.from, Date.parse("2026-10-01T00:00:00-07:00"));
  assert.equal(oct.rest, "reels I saved");

  const jan = timeRange("what about january", TZ, NOW)!; // January hasn't come yet this year: last January
  assert.equal(jan.from, Date.parse("2026-01-01T00:00:00-08:00"));

  const three = timeRange("the last 3 days", TZ, NOW)!;
  assert.equal(three.from, Date.parse("2026-12-14T00:00:00-08:00"));
  assert.ok(three.to < NOW);
});

test("questions without a time, and 'may I', aren't treated as dates", () => {
  assert.equal(timeRange("what was that retinol thing?", TZ, NOW), null);
  assert.equal(timeRange("may I see my gift ideas", TZ, NOW), null);
  assert.equal(timeRange("I decided on pasta", TZ, NOW), null);
});

test("local day boundaries follow daylight saving", () => {
  assert.equal(startOfLocalDay("2026-07-04", TZ), Date.parse("2026-07-04T00:00:00-07:00"));
  assert.equal(startOfLocalDay("2026-12-04", TZ), Date.parse("2026-12-04T00:00:00-08:00"));
  assert.match(whenLabel(NOW, TZ), /Wed, Dec 16, 10:00 AM/);
});

test("answers about a time span only use messages from then, and cite with dates", async () => {
  const s = freshStore();
  addMessage(s, "c-full", "pasta reel from last week", { at: Date.parse("2026-12-09T20:00:00-08:00") });
  addMessage(s, "c-full", "pasta idea from yesterday", { at: Date.parse("2026-12-15T19:30:00-08:00") });
  const brain = new FakeBrain(() => "You saved a pasta idea [1].");
  const ctx = {
    guildId: "g",
    asker: "Sam",
    aiChannels: ["c-full"],
    saveOnlyChannels: [],
    hiddenChannels: [],
    channelNames: new Map([["c-full", "inbox"]]),
    reminders: [],
    timeZone: TZ,
    now: NOW,
  };
  const r = await answerQuestion(brain, s, { ...ctx, question: "what did I save yesterday?" });
  assert.ok(brain.sentText().includes("pasta idea from yesterday"));
  assert.ok(!brain.sentText().includes("from last week"));
  assert.ok(brain.sentText().includes("Time asked about: yesterday"));
  assert.match(r.text, /\[\[1 · Dec 15\]\]\(</);

  const r2 = await answerQuestion(brain, s, { ...ctx, question: "pasta in October" });
  assert.match(r2.text, /Nothing saved about that from October/);
});

test("store.search can stick to a span", () => {
  const s = freshStore();
  addMessage(s, "c-full", "retinol old", { at: 1000 });
  addMessage(s, "c-full", "retinol new", { at: 5000 });
  assert.equal(s.search('"retinol"*', ["c-full"], 10, { from: 2000, to: 9000 }).length, 1);
  assert.equal(s.between(["c-full"], 0, 9000).length, 2);
});

test("citation dates are optional", () => {
  assert.equal(linkCitations("a [1]", ["u"], ["Dec 3"]), "a [[1 · Dec 3]](<u>)");
  assert.equal(linkCitations("a [1]", ["u"]), "a [[1]](<u>)");
});

// ---------- game time ----------

test("only 'Playing' activities count, with sane start times", () => {
  const p = playingFrom(
    [
      { type: 2, name: "Spotify" },
      { type: 0, name: "Valorant", timestamps: { start: new Date(NOW - 30 * MIN) } },
      { type: 0, name: "Minecraft", timestamps: { start: new Date(NOW + 60 * MIN) } }, // future: ignore the time
      { type: 4, name: "Custom Status" },
    ],
    NOW,
  );
  assert.deepEqual(p, [
    { game: "Valorant", start: NOW - 30 * MIN },
    { game: "Minecraft", start: null },
  ]);
});

test("sessions open when a game starts and close when it stops; blips are dropped", () => {
  const g = new GameLog(new Store(":memory:").db);
  g.setTracking("g", "u", true);
  assert.ok(g.isTracked("g", "u"));
  assert.ok(!g.isTracked("g", "someone-else"));

  g.observe("g", "u", [{ game: "Valorant", start: NOW }], NOW);
  assert.equal(g.openSessions("g", "u").length, 1);
  const ended = g.observe("g", "u", [], NOW + 90 * MIN);
  assert.equal(ended.length, 1);
  assert.equal(ended[0]!.ended_at - ended[0]!.started_at, 90 * MIN);

  g.observe("g", "u", [{ game: "Launcher", start: null }], NOW + 100 * MIN);
  assert.deepEqual(g.observe("g", "u", [], NOW + 100 * MIN + MIN_SESSION_MS - 1), []);
  assert.equal(g.sessions("g", "u", NOW - MIN, NOW + 200 * MIN).length, 1);

  g.setTracking("g", "u", false);
  assert.ok(!g.isTracked("g", "u"));
});

test("a restart closes sessions where they were last seen, and picks them back up if still playing", () => {
  const g = new GameLog(new Store(":memory:").db);
  g.setTracking("g", "u", true);
  const start = NOW - 60 * MIN;
  g.observe("g", "u", [{ game: "Hades", start }], NOW - 30 * MIN);
  const closed = g.closeStale(NOW);
  assert.equal(closed.length, 1);
  assert.equal(closed[0]!.ended_at, NOW - 30 * MIN);
  assert.ok(STALE_MS < 30 * MIN);
  // Still playing the same session after the restart: one session, not two.
  g.observe("g", "u", [{ game: "Hades", start }], NOW);
  assert.equal(g.sessions("g", "u", 0, NOW * 2).length, 0);
  assert.equal(g.openSessions("g", "u")[0]!.started_at, start);
});

test("game summaries total by game and call out late nights", () => {
  const s = (game: string, from: string, to: string) => ({ id: 0, guild_id: "g", user_id: "u", game, started_at: Date.parse(from), ended_at: Date.parse(to) });
  const sessions = [
    s("Valorant", "2026-12-10T22:00:00-08:00", "2026-12-11T02:14:00-08:00"),
    s("Valorant", "2026-12-12T20:00:00-08:00", "2026-12-12T21:00:00-08:00"),
    s("Hades", "2026-12-13T15:00:00-08:00", "2026-12-13T15:45:00-08:00"),
  ];
  assert.deepEqual(totalsByGame(sessions).map((t) => [t.game, t.sessions]), [["Valorant", 2], ["Hades", 1]]);
  const text = gameSummary(sessions, TZ, "this week");
  assert.match(text, /Game time, this week: 5h 59m/);
  assert.match(text, /Valorant: 5h 14m \(2×\)/);
  assert.match(text, /played until 2:14 AM \(Fri, Dec 11\)/);
  assert.equal(gameSummary([], TZ, "x"), "");
  assert.equal(duration(45 * MIN), "45m");
});

test("forget deletes someone's game time", () => {
  const g = new GameLog(new Store(":memory:").db);
  g.setTracking("g", "u", true);
  g.observe("g", "u", [{ game: "A", start: NOW }], NOW);
  g.observe("g", "u", [], NOW + 10 * MIN);
  g.forget("g", "u");
  assert.equal(g.sessions("g", "u", 0, NOW * 2).length, 0);
});

// ---------- welcome, FAQ, tour ----------

test("/help finds the right FAQ answer without AI", () => {
  assert.equal(findFaq("how do I fix a wrong filing?")[0]?.q, "It filed something wrong. How do I fix it?");
  assert.equal(findFaq("can you track my gaming hours")[0]?.q, "Can Dodo track my game time?");
  assert.equal(findFaq("who can see my journal")[0]?.q, "Who can see my stuff?");
  assert.deepEqual(findFaq("xyzzy plugh"), []);
});

test("welcome posts fit in Discord messages and link real channels", () => {
  const ids = new Map([["inbox", "111"], ["ask", "222"], ["today", "333"]]);
  const posts = welcomePosts({ ids, morningHour: 8, eveningHour: 21 });
  assert.ok(posts.length >= 3);
  for (const p of posts) assert.ok(p.length < 2000, `post is ${p.length} chars`);
  assert.ok(posts.join("\n").includes("<#111>"));
  assert.ok(posts.join("\n").includes("8:00 and 21:00"));
  assert.ok(faq(ids).every((f) => f.a.length > 0));
  assert.equal(splitPost("a".repeat(50) + "\n\n" + "b".repeat(50), 60).length, 2);
});

test("tour buttons carry the server so the tour works in DMs", () => {
  const ctx = { guildId: "G1", ids: new Map(), calendarReady: false, presenceOn: false, morningHour: 8, eveningHour: 21 };
  const one = tourStep(1, ctx);
  const ids = one.components[0]!.components.map((b) => (b.toJSON() as { custom_id: string }).custom_id);
  assert.deepEqual(ids, ["tour:2:basic:G1", "tour:2:all:G1", "tour:2:skip:G1"]);
  assert.match(tourStep(2, ctx).content, /Presence Intent/);
  assert.doesNotMatch(tourStep(2, { ...ctx, presenceOn: true }).content, /Presence Intent/);
  assert.match(tourStep(3, ctx, "✅ done").content, /^✅ done/);
  assert.equal(tourStep(4, ctx).components.length, 0);
});

test("the welcome channel is Dodo's own: off mode, kept in HQ", () => {
  assert.equal(defaultModeFor(WELCOME_CHANNEL), "off");
  assert.ok(HQ_CHANNELS.includes(WELCOME_CHANNEL));
  assert.equal(renderChecklist([{ ok: true, label: "A" }, { ok: false, label: "B", fix: "do x" }, { ok: false, label: "C", optional: true }]), "✅ A\n⚠️ B · do x\n➖ C");
});
