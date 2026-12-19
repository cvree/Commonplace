import { test } from "node:test";
import assert from "node:assert/strict";
import { deflateSync, inflateSync } from "node:zlib";
import { ScreenLog, appTotals, dayFor, normalizeReading, readScreenshot, readingLine, screenGuide, screenSummary } from "../src/screentime.js";
import { buildTimeline, dayBounds, dayTotals, timelineText, weekLines, type DayData } from "../src/timeline.js";
import { countSolutions, dailyPuzzles, makeSudoku, makeWordSearch, puzzleWords, scramble, seeded } from "../src/puzzles.js";
import { fetchWorld, parseFeed, stripHtml } from "../src/news.js";
import { clean, dayNote, pdfFromImages, printPages, renderPage, wrap, type PrintInput } from "../src/print.js";
import { BUNDLED_FONTS, resvgFonts } from "../src/fonts.js";
import { barChartSvg } from "../src/charts.js";
import { FakeBrain, addMessage, freshStore } from "./helpers.js";

const TZ = "America/Los_Angeles";
const DAY = "2026-12-16";

// ---------- screen time ----------

test("a screenshot reading is cleaned up: minutes, duplicates, junk rows", () => {
  const r = normalizeReading({
    is_screen_time: true,
    period: "day",
    date: "",
    total_minutes: 192,
    pickups: -1,
    apps: [
      { name: "Instagram", minutes: 65 },
      { name: "instagram", minutes: 60 },
      { name: "YouTube", minutes: 48 },
      { name: "", minutes: 10 },
      { name: "Weird", minutes: -3 },
    ],
  });
  assert.equal(r.ok, true);
  assert.equal(r.totalMinutes, 192);
  assert.equal(r.pickups, null);
  assert.equal(r.date, null);
  assert.deepEqual(r.apps, [
    { name: "Instagram", minutes: 65 },
    { name: "YouTube", minutes: 48 },
  ]);
});

test("not a screen time screen, or no numbers, is not ok", () => {
  assert.equal(normalizeReading({ is_screen_time: false, total_minutes: 100, apps: [] }).ok, false);
  assert.equal(normalizeReading({ is_screen_time: true, total_minutes: 0, apps: [] }).ok, false);
  // No total but app rows: the total is their sum.
  assert.equal(normalizeReading({ is_screen_time: true, total_minutes: 0, apps: [{ name: "X", minutes: 30 }] }).totalMinutes, 30);
  assert.equal(normalizeReading({ is_screen_time: true, total_minutes: 99999, apps: [] }).totalMinutes, 1440);
});

test("the day comes from the screen, the reminder, or the clock", () => {
  const base = normalizeReading({ is_screen_time: true, total_minutes: 60, apps: [] });
  assert.equal(dayFor(base, DAY, 21), DAY);
  assert.equal(dayFor(base, DAY, 1), "2026-12-15", "just after midnight means yesterday");
  assert.equal(dayFor(base, DAY, 1, "2026-12-14"), "2026-12-14", "answering last night's reminder");
  assert.equal(dayFor({ ...base, date: "2026-12-13" }, DAY, 21), "2026-12-13");
  assert.equal(dayFor({ ...base, date: "2027-01-01" }, DAY, 21), DAY, "a future date is ignored");
  assert.equal(dayFor({ ...base, date: "2026-11-01" }, DAY, 21), DAY, "a date long ago is ignored");
});

test("reading a screenshot is one quick AI call with the picture", async () => {
  const brain = new FakeBrain(() => JSON.stringify({ is_screen_time: true, period: "day", date: "", total_minutes: 125, pickups: 40, apps: [{ name: "TikTok", minutes: 70 }] }));
  const r = await readScreenshot(brain, [{ inlineData: { mimeType: "image/png", data: "AAAA" } }], DAY, "Wednesday");
  assert.equal(brain.calls.length, 1);
  assert.equal(brain.calls[0]!.tier, "fast");
  assert.ok(brain.calls[0]!.json);
  assert.equal(r.totalMinutes, 125);
  assert.match(readingLine(DAY, r, 120), /2h 05m.*Wed, Dec 16.*\(goal 2h 00m\)/s);
  assert.match(readingLine(DAY, r, 180), /under your 3h 00m goal/);
});

test("screen time is saved per day, replaced by a newer screenshot, and forgotten on request", () => {
  const store = freshStore();
  const log = new ScreenLog(store.db);
  log.setTracking("g", "u1", true);
  const r = normalizeReading({ is_screen_time: true, total_minutes: 200, apps: [{ name: "Instagram", minutes: 90 }, { name: "Discord", minutes: 30 }] });
  log.save("g", "u1", "2026-12-15", r);
  log.save("g", "u1", DAY, r);
  log.save("g", "u1", DAY, { ...r, totalMinutes: 150, apps: [{ name: "YouTube", minutes: 50 }] });
  assert.equal(log.day("g", "u1", DAY)!.total_min, 150);
  assert.deepEqual(log.apps("g", "u1", DAY, DAY).map((a) => a.app), ["YouTube"]);
  assert.equal(log.days("g", "u1", "2026-12-10", DAY).length, 2);
  assert.deepEqual(appTotals(log.apps("g", "u1", "2026-12-10", DAY))[0], { app: "Instagram", minutes: 90 });
  log.setGoal("g", "u1", 180);
  assert.equal(log.user("g", "u1")!.goal_min, 180);
  assert.equal(log.isOn("g", "u1"), true);
  assert.equal(log.users("g").length, 1);
  log.setTracking("g", "u1", false);
  assert.equal(log.users("g").length, 0);
  log.forget("g", "u1");
  assert.equal(log.days("g", "u1", "2026-01-01", DAY).length, 0);
});

test("the weekly screen time summary compares with the week before and counts goal days", () => {
  const days = [
    { guild_id: "g", user_id: "u", day: "2026-12-14", total_min: 120, pickups: null, at: 0 },
    { guild_id: "g", user_id: "u", day: "2026-12-15", total_min: 240, pickups: null, at: 0 },
  ];
  const prev = [{ guild_id: "g", user_id: "u", day: "2026-12-07", total_min: 300, pickups: null, at: 0 }];
  const text = screenSummary(days, [{ day: "2026-12-14", app: "Instagram", minutes: 60 }], "this week", prev, 150);
  assert.match(text, /3h 00m a day/);
  assert.match(text, /less than the week before/);
  assert.match(text, /Lightest: Mon, Dec 14/);
  assert.match(text, /goal on 1 of 2 days/);
  assert.match(text, /Instagram: 30m a day/);
  assert.equal(screenSummary([], [], "x"), "");
});

test("the screenshot walkthrough hand-holds both phones, ending with how to send it", () => {
  for (const device of ["iphone", "android"] as const) {
    const steps = screenGuide(device, 21);
    assert.ok(steps.length >= 4);
    assert.ok(steps.every((s) => s.title && s.body.length > 40 && s.body.length < 1800));
    assert.match(steps.map((s) => s.body).join("\n"), /DM me/);
  }
  assert.match(screenGuide("iphone", 21).map((s) => s.body).join(), /See All App & Website Activity/);
  assert.match(screenGuide("android", 21).map((s) => s.body).join(), /Digital Wellbeing/);
});

// ---------- timeline ----------

function sampleDay(): { data: DayData; bounds: { from: number; to: number } } {
  const bounds = dayBounds(DAY, TZ);
  const h = (hh: number, mm = 0) => bounds.from + (hh * 60 + mm) * 60_000;
  return {
    bounds,
    data: {
      day: DAY,
      games: [
        { game: "Minecraft", started_at: h(19), ended_at: h(20) },
        { game: "Minecraft", started_at: h(20, 5), ended_at: h(21) }, // a relaunch: one session
        { game: "Late Game", started_at: h(23, 30), ended_at: h(25) }, // runs past midnight: clipped
      ],
      habits: [
        { name: "Water", emoji: "💧", at: h(8), result: "done" },
        { name: "Workout", emoji: "🏃", at: h(9), result: "skip" },
      ],
      openHabits: [{ name: "Focus", emoji: "🛡️" }],
      saves: [{ title: "Pottery class for Mom", collection: "Gifts", emoji: "🎁", at: h(13) }],
      reminders: [{ text: "Call grandma", due_at: h(17), done: true }],
      calendar: [
        { summary: "Dentist", start: h(15), end: h(16), allDay: false },
        { summary: "Holiday", start: bounds.from, end: bounds.to, allDay: true },
      ],
      screen: { total_min: 192, pickups: 50, apps: [{ app: "Instagram", minutes: 65 }] },
    },
  };
}

test("a day's local midnight boundaries follow the time zone", () => {
  const b = dayBounds(DAY, TZ);
  assert.equal(b.from, Date.parse("2026-12-16T00:00:00-08:00"));
  assert.equal(b.to - b.from, 86_400_000);
  // Spring forward: a 23-hour day.
  const dst = dayBounds("2026-03-08", TZ);
  assert.equal(dst.to - dst.from, 23 * 3_600_000);
});

test("the timeline puts everything in time order with all-day items first", () => {
  const { data, bounds } = sampleDay();
  const events = buildTimeline(data, bounds);
  assert.deepEqual(
    events.map((e) => e.kind),
    ["calendar", "screen", "habit", "save", "calendar", "reminder", "game", "game"],
  );
  assert.equal(events.filter((e) => e.kind === "habit").length, 1, "skips aren't shown as done");
  const games = events.filter((e) => e.kind === "game");
  assert.equal(games[0]!.detail, "2h 00m", "relaunch merged");
  assert.equal(games[1]!.end, bounds.to, "clipped at midnight");
  const t = dayTotals(data, events);
  assert.deepEqual(t, { screenMin: 192, gameMin: 150, habitsDone: 1, habitsTotal: 2, saves: 1, reminders: 1 });
  const text = timelineText(DAY, events, t, TZ);
  assert.match(text, /Wednesday, December 16, 2026/);
  assert.match(text, /📱 3h 12m · 🎮 2h 30m · ✅ 1\/2 habits · 📌 1 saved/);
  assert.match(text, /8:00 AM.*💧 Water/);
  assert.match(text, /7:00 PM–9:00 PM.*Minecraft \(2h 00m\)/);
  assert.match(text, /Call grandma ✔/);
  assert.ok(text.length < 2000);
  assert.match(timelineText(DAY, [], { ...t, screenMin: null }, TZ), /Nothing logged yet/);
});

test("a week reads as one line per day", () => {
  const { data, bounds } = sampleDay();
  const t = dayTotals(data, buildTimeline(data, bounds));
  const lines = weekLines([
    { day: "2026-12-15", totals: { ...t, screenMin: null, gameMin: 0, habitsTotal: 0, saves: 0 } },
    { day: DAY, totals: t },
  ]);
  assert.match(lines, /`Tue` 📱 – · 🎮 – · ✅ – · 📌 –/);
  assert.match(lines, /`Wed` 📱 3h 12m · 🎮 2h 30m · ✅ 1\/2 · 📌 1/);
});

test("the timeline's saves come from what that person posted that day", () => {
  const store = freshStore();
  const b = dayBounds(DAY, TZ);
  const id = addMessage(store, "c-full", "pottery class for mom", { at: b.from + 3_600_000 });
  store.saveEntry({ message_id: id, kind: "idea", collection: "gifts", title: "Pottery class", summary: "", tags: [], group_key: "Mom", created_at: b.from + 3_600_000 });
  const old = addMessage(store, "c-full", "older", { at: b.from - 3_600_000 });
  store.saveEntry({ message_id: old, kind: "note", collection: "other", title: "Older", summary: "", tags: [], group_key: null, created_at: b.from - 3_600_000 });
  assert.deepEqual(store.entriesByAuthor("g", "u1", b.from, b.to).map((e) => e.title), ["Pottery class"]);
  assert.equal(store.entriesByAuthor("g", "someone-else", b.from, b.to).length, 0);
  store.addReminder({ guild_id: "g", user_id: "u1", channel_id: "c-full", text: "Call", due_at: b.from + 5 * 3_600_000, repeat: null, source_message_id: null });
  assert.equal(store.remindersFor("g", "u1", b.from, b.to).length, 1);
  store.setLifeUser("g", "u1", "Sam", DAY);
  store.logSystem("g", "u1", "hydration", DAY, "done");
  assert.equal(store.lifeLogsOn("g", "u1", DAY)[0]!.system_id, "hydration");
});

// ---------- puzzles ----------

test("sudoku has exactly one answer, matches its solution, and is the same for the same day", () => {
  const s = makeSudoku("2026-12-16:u1", "medium");
  assert.equal(countSolutions([...s.puzzle]), 1);
  assert.ok(s.puzzle.every((v, i) => v === 0 || v === s.solution[i]));
  const given = s.puzzle.filter(Boolean).length;
  assert.ok(given >= 33 && given <= 40, `clues: ${given}`);
  for (let r = 0; r < 9; r++) assert.equal(new Set(s.solution.slice(r * 9, r * 9 + 9)).size, 9);
  assert.deepEqual(makeSudoku("2026-12-16:u1", "medium").puzzle, s.puzzle);
  assert.notDeepEqual(makeSudoku("2026-12-17:u1", "medium").puzzle, s.puzzle);
});

test("the word search hides the day's own words, in a grid of letters", () => {
  const words = puzzleWords(["Minecraft", "Stardew Valley", "Pottery class for Mom 🎁", "a an it"], seeded("x"));
  assert.equal(words.length, 10);
  assert.ok(words.includes("MINECRAFT"));
  assert.ok(words.every((w) => /^[A-Z]{4,11}$/.test(w)));
  const ws = makeWordSearch("x", words);
  assert.equal(ws.grid.length, 13 * 13);
  assert.ok(ws.grid.every((c) => /^[A-Z]$/.test(c)));
  assert.ok(ws.words.length >= 8);
});

test("a scramble is never the word itself; yesterday's answers can be rebuilt", () => {
  const rnd = seeded("s");
  for (const w of ["COFFEE", "PIZZA", "MANGO"]) {
    const m = scramble(w, rnd);
    assert.notEqual(m, w);
    assert.deepEqual([...m].sort(), [...w].sort());
  }
  const today = dailyPuzzles("2026-12-16:u1", "2026-12-15:u1", 3, ["Minecraft"]);
  const yesterday = dailyPuzzles("2026-12-15:u1", "2026-12-14:u1", 2, []);
  assert.deepEqual(today.yesterday.sudoku.solution, yesterday.sudoku.solution);
  assert.deepEqual(today.yesterday.riddle, yesterday.riddle);
  assert.deepEqual(today.yesterday.scrambles, yesterday.scrambles.map((s) => s.answer));
  assert.ok(!today.words.words.some((w) => today.scrambles.some((s) => s.answer === w)), "no scramble answer in the word search");
});

// ---------- news ----------

test("the Wikipedia feed becomes plain news lines, history, and most-read", () => {
  const feed = parseFeed({
    news: [{ story: "<!--Dec 14--> A <a href='/wiki/X'>spacecraft</a> lands on the &amp; Moon&#39;s far side." }, { story: "" }, {}],
    onthisday: [{ year: 1773, text: "Boston Tea Party." }, { text: "no year" }],
    mostread: { articles: [{ normalizedtitle: "Main Page" }, { normalizedtitle: "Taylor Swift" }, { titles: { normalized: "Moon" } }] },
  });
  assert.deepEqual(feed.news, [{ text: "A spacecraft lands on the & Moon's far side." }]);
  assert.deepEqual(feed.onThisDay, [{ year: 1773, text: "Boston Tea Party." }]);
  assert.deepEqual(feed.mostRead, ["Taylor Swift", "Moon"]);
  assert.deepEqual(parseFeed(null), { news: [], onThisDay: [], mostRead: [] });
  assert.equal(stripHtml("<b>a</b>&nbsp; b"), "a b");
});

test("fetching the news never throws, and falls back to the mirror", async () => {
  const urls: string[] = [];
  const failing = (async (url: string) => {
    urls.push(String(url));
    throw new Error("offline");
  }) as unknown as typeof fetch;
  assert.deepEqual(await fetchWorld(DAY, failing), { news: [], onThisDay: [], mostRead: [] });
  assert.deepEqual(urls, ["https://en.wikipedia.org/api/rest_v1/feed/featured/2026/12/16", "https://api.wikimedia.org/feed/v1/wikipedia/en/featured/2026/12/16"]);
  const ok = (async () => new Response(JSON.stringify({ news: [{ story: "Big thing happened this week." }] }), { status: 200 })) as unknown as typeof fetch;
  assert.equal((await fetchWorld(DAY, ok)).news.length, 1);
});

// ---------- printout ----------

function printInput(over: Partial<PrintInput> = {}): PrintInput {
  const { data, bounds } = sampleDay();
  const events = buildTimeline(data, bounds);
  return {
    name: "Sam 🦤",
    day: DAY,
    edition: "evening",
    timeZone: TZ,
    events,
    totals: dayTotals(data, events),
    topApps: data.screen!.apps,
    coming: [{ at: null, text: "Mom's birthday" }],
    comingLabel: "Tomorrow",
    habits: ["Water", "Workout"],
    world: { news: [{ text: "A spacecraft lands on the Moon's far side." }], onThisDay: [{ year: 1773, text: "Boston Tea Party." }], mostRead: ["Moon"] },
    puzzles: dailyPuzzles("2026-12-16:u1", "2026-12-15:u1", 3, ["Minecraft"]),
    ...over,
  };
}

test("text for print drops emoji and wraps to width with an ellipsis", () => {
  assert.equal(clean("Retinol 🧴 routine 👍🏽 <:dodo:123>"), "Retinol routine");
  const lines = wrap("one two three four five six seven eight nine ten eleven twelve", 10, 60, 2);
  assert.equal(lines.length, 2);
  assert.ok(lines[1]!.endsWith("…"));
  assert.ok(wrap("supercalifragilisticexpialidocious", 10, 40).length > 1, "a long word is broken");
});

test("the day note is written from the numbers", () => {
  const p = printInput();
  assert.equal(dayNote(p.totals, p.events), "1 of 2 habits done, 2h 30m of games, mostly Minecraft, 3h 12m on your phone and 1 thing saved.");
  assert.match(dayNote({ screenMin: null, gameMin: 0, habitsDone: 0, habitsTotal: 0, saves: 0, reminders: 0 }, []), /quiet day/);
});

test("a normal day and a busy day both print on one double-sided sheet; only Sundays get a second", () => {
  const pages = printPages(printInput());
  assert.equal(pages.length, 2);
  assert.ok(pages.every((p) => p.startsWith("<svg") && p.includes('viewBox="0 0 612 792"')));
  assert.match(pages[0]!, /Dodo Daily/);
  assert.match(pages[0]!, /Your day/);
  assert.match(pages[0]!, /Tomorrow/);
  assert.match(pages[0]!, /for Sam</);
  assert.doesNotMatch(pages[0]!, /🦤/);
  assert.match(pages[1]!, /Big news this week/);
  assert.match(pages[1]!, /spacecraft/);
  assert.match(pages[1]!, /Sudoku/);
  assert.match(pages[1]!, /Yesterday&#39;s answers|Yesterday's answers/);

  const sunday = printPages(printInput({ edition: "sunday", week: [{ day: DAY, totals: printInput().totals }], bonus: makeSudoku("b", "tricky") }));
  assert.equal(sunday.length, 4);
  assert.match(sunday[2]!, /Your week/);
  assert.match(sunday[3]!, /Bonus round/);

  const { data, bounds } = sampleDay();
  const busy = { ...data, saves: Array.from({ length: 70 }, (_, k) => ({ title: `Saved thing ${k}`, collection: "Ideas", emoji: "", at: bounds.from + k * 60_000 })) };
  const events = buildTimeline(busy, bounds);
  const busyPages = printPages(printInput({ events, totals: dayTotals(busy, events) }));
  assert.equal(busyPages.length, 2, "a busy day never adds pages");
  assert.match(busyPages[0]!, /Saved today · 70/);
  assert.match(busyPages[0]!, /more\. \/timeline in Discord has every one/);

  const manyGames = { ...data, games: Array.from({ length: 60 }, (_, k) => ({ game: `Game ${k}`, started_at: bounds.from + k * 20 * 60_000, ended_at: bounds.from + k * 20 * 60_000 + 15 * 60_000 })) };
  const ge = buildTimeline(manyGames, bounds);
  const gamePages = printPages(printInput({ events: ge, totals: dayTotals(manyGames, ge) }));
  assert.equal(gamePages.length, 2);
  assert.match(gamePages[0]!, /more\. \/timeline in Discord has the full day/);
});

test("the printout's fonts ship with the code, so text can't vanish on a server without system fonts", async () => {
  const fonts = resvgFonts();
  assert.equal(fonts.fontFiles.length, BUNDLED_FONTS.length, "every bundled font file is there");
  assert.equal(fonts.loadSystemFonts, false, "no system fonts needed");
  // Draw just a word and check it left ink on the page.
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="200" height="60" font-family="Inter"><rect width="200" height="60" fill="#fff"/><text x="10" y="40" font-size="30" font-family="Fredoka" font-weight="700">Dodo</text></svg>`;
  const { Resvg } = await import("@resvg/resvg-js");
  const px = new Resvg(svg, { font: fonts }).render().pixels;
  let dark = 0;
  for (let i = 0; i < px.length; i += 4) if (px[i]! < 100) dark++;
  assert.ok(dark > 200, `text was drawn (${dark} dark pixels)`);
  const pageSvg = printPages(printInput())[0]!;
  const { pixels } = await renderPage(pageSvg, 40);
  let ink = 0;
  for (let i = 0; i < pixels.length; i += 4) if (pixels[i]! < 80 && pixels[i + 1]! < 80) ink++;
  assert.ok(ink > 500, "the front page has dark text on it");
});

test("the print pages escape what people typed", () => {
  const { data, bounds } = sampleDay();
  const bad = { ...data, saves: [{ title: `<script>"x" & y</script>`, collection: "Ideas", emoji: "", at: bounds.from + 1000 }] };
  const events = buildTimeline(bad, bounds);
  const [front] = printPages(printInput({ events, totals: dayTotals(bad, events) }));
  assert.doesNotMatch(front!, /<script>/);
  assert.match(front!, /&lt;script&gt;/);
});

test("the PDF is well formed: header, one image per page, a correct cross-reference table", () => {
  const raw = Buffer.alloc(2 * 2 * 3, 255);
  const img = { width: 2, height: 2, rgbDeflated: deflateSync(raw) };
  const pdf = pdfFromImages([img, img]);
  const s = pdf.toString("latin1");
  assert.ok(s.startsWith("%PDF-1.4"));
  assert.ok(s.trimEnd().endsWith("%%EOF"));
  assert.match(s, /\/Count 2/);
  assert.equal(s.match(/\/Subtype \/Image/g)!.length, 2);
  // Every xref offset points at its object.
  const xrefAt = Number(s.match(/startxref\n(\d+)/)![1]);
  const entries = s.slice(xrefAt).split("\n").slice(3, 3 + 8);
  entries.forEach((line, k) => {
    const off = Number(line.slice(0, 10));
    assert.ok(s.startsWith(`${k + 1} 0 obj`, off), `object ${k + 1}`);
  });
  const stream = pdf.subarray(pdf.indexOf("stream\n", s.indexOf("/Subtype /Image")) + 7);
  assert.deepEqual(inflateSync(stream.subarray(0, img.rgbDeflated.length)), raw);
});

test("the bar chart draws one bar per day, a goal line, and labels", () => {
  const svg = barChartSvg([{ label: "Mon", value: 120 }, { label: "Tue", value: 0 }, { label: "Wed", value: 90, extra: 30 }], "Screen time", { goal: 100, legend: ["screen time", "games"] });
  assert.match(svg, /goal 1h 40/);
  assert.match(svg, /2h</);
  assert.match(svg, />Tue</);
  assert.match(svg, /viewBox/);
});

test("the front carries your quote, Quizit and birthdays, with the Quizit answer upside down on the back", () => {
  const extras = {
    word: { word: "laconic", definition: "Using very few words" },
    quote: { text: "How we spend our days is how we spend our lives.", today: "Swap one scroll session for a walk." },
    birthdays: ["Mom · Mar 3 (tomorrow)"],
    fit: "8,430 steps · 6.8 h sleep · 182.4 lb",
  };
  const [front, back] = printPages(printInput({ extras }));
  assert.match(front!, /Quizit/);
  assert.match(front!, /Using very few words/);
  assert.doesNotMatch(front!, /laconic/, "the answer isn't on the front");
  assert.match(front!, /Quote of the day/);
  assert.match(front!, /Birthdays soon/);
  assert.match(front!, /From your watch/);
  assert.match(back!, /Today&#39;s Quizit: laconic|Today's Quizit: laconic/);
  assert.equal(printPages(printInput({ extras })).length, 2, "still one sheet");
});
