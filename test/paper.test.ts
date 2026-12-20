import { test } from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import jsQR from "jsqr";
import { issueDates, daysBetween } from "../src/paper/dates.js";
import { judgeQuote, pickQuote, type QuoteSource } from "../src/paper/quotes.js";
import { collectCommitments, comingUp, isQuestion, parsePlan, scheduleRows } from "../src/paper/commitments.js";
import { parseGoalSheet, plannerGoals, rankGoals } from "../src/paper/goals.js";
import { checkDraft, writeNews } from "../src/paper/news.js";
import { forecastStrip } from "../src/paper/weather.js";
import { parseIcs, pickListings, readPrice, clubIdea } from "../src/paper/events.js";
import { resolveRoles, sourceStatus, type SourceChannel } from "../src/paper/sources.js";
import { makeHunt, solveHunt, verifyHunt } from "../src/paper/wordhunt.js";
import { convert, makeConversions } from "../src/paper/games/conversions.js";
import { countSolutions, makeMainGame } from "../src/paper/games/main.js";
import { Freshness, pickGameType } from "../src/paper/freshness.js";
import { dueForReview, huntLabel, huntToken, pickTerms, termsFromPost } from "../src/paper/vocab.js";
import { fitIssue, paperPages, dropMiddle } from "../src/paper/layout/pages.js";
import { qrSvg } from "../src/paper/layout/qr.js";
import { paperPdf, renderGray } from "../src/paper/pdf.js";
import { planIssue } from "../src/paper/plan.js";
import { PaperStore } from "../src/paper/store.js";
import { checkRun, simulateRun } from "../src/paper/simulate.js";
import { DECEMBER_SHEET, fixtureInputs, GUILD, READER, TZ, VOCAB_POSTS } from "../src/paper/sample-fixtures.js";
import { RESERVE } from "../src/paper/stories.js";
import { FakeBrain, addMessage, freshStore } from "./helpers.js";
import { PaperService } from "../src/paper/service.js";

const at = (iso: string) => Date.parse(iso);

// ---------- dates ----------

test("Saturday evening and Sunday morning both plan Sunday; cutoffs differ", () => {
  const sat = issueDates({ kind: "evening" }, TZ, at("2026-12-20T04:30:00Z")); // Sat 8:30 pm PST
  const sun = issueDates({ kind: "morning" }, TZ, at("2026-12-20T14:00:00Z")); // Sun 6 am PST
  assert.equal(sat.planDate, "2026-12-20");
  assert.equal(sun.planDate, "2026-12-20");
  assert.equal(sat.activityDate, "2026-12-19");
  assert.equal(sun.activityDate, "2026-12-19");
  assert.ok(sat.sunday && sun.sunday);
  assert.ok(sat.cutoff < sun.cutoff);
});

test("dates survive month and year rollover and the DST change", () => {
  const nye = issueDates({ kind: "evening" }, TZ, at("2027-01-01T05:00:00Z")); // Dec 31, 9 pm PST
  assert.equal(nye.planDate, "2027-01-01");
  assert.equal(nye.nextDate, "2027-01-02");
  const dst = issueDates({ kind: "evening" }, TZ, at("2027-03-14T04:00:00Z")); // Sat Mar 13, 8 pm PST, the night clocks spring forward
  assert.equal(dst.planDate, "2027-03-14");
  assert.equal(daysBetween("2027-03-13", "2027-03-15"), 2);
  const explicit = issueDates({ kind: "explicit", planDate: "2027-02-01" }, TZ, at("2027-03-01T00:00:00Z"));
  assert.equal(explicit.planDate, "2027-02-01");
  assert.ok(explicit.cutoff <= at("2027-02-01T08:00:00Z"), "explicit back-issue never sees later data");
});

// ---------- quotes ----------

const q = (content: string, extra: Partial<QuoteSource> = {}): QuoteSource => ({ id: String(Math.random()), channelId: "c", place: "quotes-to-quote", authorIsBot: false, content, createdAt: 0, ...extra });

test("quotes: complete saved ones only; never labels, truncations or bot posts", () => {
  assert.ok(judgeQuote(q('"The important thing is not to stop questioning. Curiosity has its own reason for existing." — Albert Einstein')));
  assert.equal(judgeQuote(q("Repeat Defend Gameplan")), null);
  assert.equal(judgeQuote(q("The best way to predict the future is to…")), null);
  assert.equal(judgeQuote(q('"Small steps add up to big results." — Dodo', { authorIsBot: true })), null);
  assert.equal(judgeQuote(q("Remind me to call the bank at 5")), null);
  const picked = pickQuote([q("Repeat Defend Gameplan"), q("Leave every kitchen cleaner than you found it, and every friend a little happier.", { place: "Advice: Grandma Lupe" })], new Set(), 1);
  assert.match(picked!.text, /kitchen cleaner/);
  assert.equal(pickQuote([q("Repeat Defend Gameplan")], new Set(), 1), null, "no fallback bank");
});

// ---------- commitments ----------

test("commitments: newest post wins, cancellations apply, questions are not plans", () => {
  const posted = at("2026-12-26T17:00:00Z");
  assert.ok(isQuestion("is the potluck at 6 on Tuesday?"));
  assert.ok(parsePlan("climbing with Theo tomorrow 2pm", posted, TZ));
  const items = collectCommitments({
    timeZone: TZ,
    planDate: "2026-12-27",
    horizonDays: 7,
    cutoff: at("2026-12-27T04:00:00Z"),
    calendar: [],
    reminders: [],
    birthdays: [],
    accepted: [],
    posts: [
      { id: "1", channelId: "t", authorId: "u", content: "climbing with Theo tomorrow 2pm", createdAt: at("2026-12-26T04:00:00Z") },
      { id: "2", channelId: "t", authorId: "u", content: "climbing with Theo moved to 4pm tomorrow", createdAt: at("2026-12-26T17:00:00Z") },
      { id: "3", channelId: "t", authorId: "u", content: "is the potluck at 6 on Tuesday?", createdAt: at("2026-12-26T18:00:00Z") },
      { id: "4", channelId: "t", authorId: "u", content: "Thursday 7pm board game night at Ines's", createdAt: at("2026-12-26T19:00:00Z") },
      { id: "5", channelId: "t", authorId: "u", content: "board game night cancelled", createdAt: at("2026-12-26T23:00:00Z") },
    ],
  });
  const texts = items.map((c) => c.text.toLowerCase());
  assert.equal(texts.filter((t) => t.includes("climbing")).length, 1);
  const rows = scheduleRows(items, "2026-12-27", TZ, null);
  assert.ok(rows.some((r) => r.time === "4 pm" && /climbing/i.test(r.text ?? "")), "moved to 4 pm");
  assert.ok(!texts.some((t) => t.includes("potluck")), "a question isn't a plan");
  assert.ok(!texts.some((t) => t.includes("board game")), "cancelled");
});

test("a paid listing the reader only bookmarked isn't a commitment; an accepted one is", () => {
  const base = { timeZone: TZ, planDate: "2026-12-27", horizonDays: 7, cutoff: at("2026-12-27T04:00:00Z"), calendar: [], reminders: [], birthdays: [], posts: [] };
  assert.equal(comingUp(collectCommitments({ ...base, accepted: [] }), "2026-12-27", TZ).length, 0);
  const acc = collectCommitments({ ...base, accepted: [{ id: "e1", title: "Winter choir concert", start: at("2026-12-29T00:00:00Z") }] });
  assert.ok(acc.some((c) => c.source === "accepted"));
});

// ---------- goals ----------

test("goal sheets parse months, uncertain items and keep initials; a changed sheet changes the planner", () => {
  const sheet = parseGoalSheet(DECEMBER_SHEET, 2026);
  assert.ok(sheet.month.startsWith("2026-12"));
  const ranked = rankGoals(sheet, null, "2026-12-27", null, [], "s");
  const goals = plannerGoals(ranked, "s");
  assert.equal(goals.length, 3);
  const other = parseGoalSheet("December goals\n- Finish the R.G. book\n- Learn to juggle\n- Call grandma every Sunday", 2026);
  const g2 = plannerGoals(rankGoals(other, null, "2026-12-27", null, [], "s"), "s");
  assert.notDeepEqual(g2.map((g) => g.text), goals.map((g) => g.text));
  assert.ok(g2.some((g) => g.text.includes("R.G.")));
  assert.ok(g2.some((g) => g.pageLine), "book goal gets only a page line");
});

// ---------- news ----------

test("news needs a model and verified details; invalid model output is rejected", async () => {
  assert.equal((await writeNews(null, [], "2026-12-27", "2026-12-27", Date.now(), [])).story, null);
  const items = [{ text: "Scientists report a new deep-sea species off Monterey.", links: [{ title: "Deep-sea species", extract: "Researchers described a new species found at 3,200 meters.", url: "https://en.wikipedia.org/wiki/Example" }] }];
  const garbage = new FakeBrain(() => "not json at all");
  const r = await writeNews(garbage, items as never, "2026-12-27", "2026-12-27", at("2026-12-28T00:00:00Z"), []);
  assert.equal(r.story, null);
  const problems = checkDraft({ kicker: "OCEANS", headline: "A new species in the deep", dek: "x", paragraphs: ["Found at 9,999 meters, the animal surprised everyone who saw it there.", "b".repeat(40), "c".repeat(40)], subject: "earth", angle: "explainer" } as never, "Researchers described a new species found at 3,200 meters.");
  assert.ok(problems.length > 0, "an unsupported number is caught");
});

// ---------- weather ----------

test("a stale forecast is left off instead of printed", () => {
  const cached = { fetchedAt: at("2026-12-25T12:00:00Z"), alerts: [], periods: [{ startTime: "2026-12-27T06:00:00-08:00", isDaytime: true, temperature: 70, temperatureUnit: "F", windSpeed: "5 mph", shortForecast: "Sunny", probabilityOfPrecipitation: { value: 0 } }] };
  assert.deepEqual(forecastStrip(cached as never, "2026-12-27", "2026-12-28", at("2026-12-27T14:00:00Z")), []);
});

// ---------- events ----------

test("listings: free vs paid, over $100, sold out and cancelled are handled", () => {
  assert.equal(readPrice("Free. Bring water.").free, true);
  assert.equal(readPrice("Tickets $15 in advance, $20 at the door.").min, 15);
  assert.match(readPrice("Spectators free. Race entry $45").label, /watch.*45/i, "spectating and entering are priced separately");
  const ics = [
    "BEGIN:VCALENDAR",
    "BEGIN:VEVENT\nUID:a\nDTSTART;TZID=America/Los_Angeles:20261227T190000\nSUMMARY:Community star party\nLOCATION:Lawn, Camarillo\nDESCRIPTION:Free telescopes.\nEND:VEVENT",
    "BEGIN:VEVENT\nUID:b\nDTSTART;TZID=America/Los_Angeles:20261227T180000\nSUMMARY:Harbor gala\nLOCATION:Club, Ventura\nDESCRIPTION:$185 per person.\nEND:VEVENT",
    "BEGIN:VEVENT\nUID:c\nDTSTART;TZID=America/Los_Angeles:20261227T170000\nSUMMARY:Night market\nLOCATION:Plaza, Oxnard\nDESCRIPTION:Free entry.\nSTATUS:CANCELLED\nEND:VEVENT",
    "BEGIN:VEVENT\nUID:d\nDTSTART;TZID=America/Los_Angeles:20261228T074500\nSUMMARY:Harbor 5K\nLOCATION:Park, Port Hueneme\nDESCRIPTION:Entry $45. Sold out.\nEND:VEVENT",
    "END:VCALENDAR",
  ].join("\n");
  const ev = parseIcs(ics, "feed.example.org", TZ);
  const pick = pickListings(ev, "2026-12-27", TZ, at("2026-12-27T14:00:00Z"), [], [], new Set(), 3);
  assert.deepEqual(pick.listings.map((l) => l.title), ["Community star party"]);
  const why = Object.fromEntries(pick.rejected.map((r) => [r.id.split(":").pop(), r.why]));
  assert.ok(Object.values(why).includes("over $100"));
  assert.ok(Object.values(why).includes("cancelled"));
  assert.ok(Object.values(why).includes("sold out"));
});

test("the CSUCI club idea waits 14 days and never repeats an idea", () => {
  assert.equal(clubIdea(5, new Set(), 1), null);
  const a = clubIdea(null, new Set(), 1)!;
  const b = clubIdea(20, new Set([a.id]), 1)!;
  assert.notEqual(a.id, b.id);
});

// ---------- sources & privacy ----------

const ch = (o: Partial<SourceChannel> & { id: string; name: string }): SourceChannel => ({ isThread: false, recipientCanView: true, botCanRead: true, mode: "full", ...o });

test("sources: revoked access, off channels and exclusions never feed the paper; same-name channels stay distinct", () => {
  const channels = [
    ch({ id: "1", name: "vocab-words" }),
    ch({ id: "2", name: "vocab-words", categoryName: "Archive", recipientCanView: false }),
    ch({ id: "3", name: "quotes-to-quote", mode: "off" }),
    ch({ id: "4", name: "checklist-goals", botCanRead: false }),
    ch({ id: "5", name: "today" }),
  ];
  const roles = resolveRoles(channels, { explicit: {}, excluded: ["5"], offRoles: [] });
  assert.deepEqual(roles.get("vocab")?.map((c) => c.id), ["1"]);
  assert.equal(roles.get("quotes")?.length ?? 0, 0);
  assert.equal(roles.get("goals")?.length ?? 0, 0);
  assert.equal(roles.get("today")?.length ?? 0, 0);
  const status = sourceStatus(channels, roles, new Map(), { explicit: {}, excluded: ["5"], offRoles: [] });
  assert.ok(!JSON.stringify(status).includes('"2"'), "a channel the reader can't see isn't even named");
});

test("deleting a cited message invalidates the saved issue", () => {
  const store = new PaperStore(new DatabaseSync(":memory:"));
  const { inputs } = fixtureInputs({ planDate: "2026-12-27", ledger: [] });
  const issue = fitIssue(planIssue(inputs));
  store.saveIssue(GUILD, READER, issue, false);
  const cited = issue.evidence.find((e) => e.messageId)!.messageId!;
  assert.ok(store.invalidateIssuesCiting(cited) >= 1);
  assert.equal(store.latestIssue(GUILD, READER), null);
});

// ---------- vocab & word hunt ----------

test("vocab: multiword terms, a thread post beyond the old 1,000-message window, phrase labels", () => {
  const terms = VOCAB_POSTS.flatMap((p) => termsFromPost(p.content));
  assert.ok(terms.some((t) => t.term === "Halo effect"), "the 2025 thread post is indexed");
  assert.equal(huntToken("Pygmalion effect", 13), "PYGMALION");
  assert.equal(huntLabel("Pygmalion effect", "PYGMALION"), "PYGMALION effect");
  assert.equal(huntLabel("Halo effect", "HALOEFFECT"), "Halo effect");
});

test("spaced review brings a missed word back on days 1, 3, 7 and 14", () => {
  const h = [{ term_key: "laconic", plan_date: "2026-12-01", result: "wrong" }];
  for (const [d, due] of [["2026-12-02", true], ["2026-12-03", false], ["2026-12-04", true], ["2026-12-08", true], ["2026-12-15", true], ["2026-12-16", false]] as const) assert.equal(dueForReview(h, d).includes("laconic"), due, d);
  const f = new Freshness([], "2026-12-02");
  const saved = [{ key: "laconic", term: "Laconic", saved: true }, { key: "koan", term: "Koan", saved: true }];
  assert.equal(pickTerms(saved, [], f, h, "s", 1).picked[0]!.key, "laconic");
});

test("word hunts verify with an independent solver in every mode", () => {
  const entries = ["ORBIT", "PLASMA", "QUASAR", "NEBULA", "COMET", "PULSAR", "GALAXY", "METEOR", "ZENITH", "APOGEE"].map((t) => ({ token: t, term: t.toLowerCase(), saved: true, clue: `clue ${t}` }));
  for (const mode of ["saved", "clues", "message", "definitions"] as const) {
    const h = makeHunt({ mode, size: 15, entries, message: "STARS", messageHint: "h", questions: [] }, `s-${mode}`);
    assert.deepEqual(verifyHunt(h), [], mode);
    const solved = solveHunt(h.grid, entries.map((e) => e.token), mode === "message" ? h.circled : undefined);
    for (const e of entries) assert.equal(solved.found.get(e.token)?.length, 1, `${mode} ${e.token}`);
    if (mode === "message") assert.equal(solved.message, "STARS");
  }
});

// ---------- games ----------

test("conversions use exact factors, round once, and mix at least three kinds", () => {
  for (let i = 0; i < 30; i++) {
    const c = makeConversions(`seed-${i}`);
    assert.equal(c.rows.length, 4);
    assert.ok(new Set(c.kinds).size >= 3);
  }
  assert.equal(convert("mi-km", 26.2), 26.2 * 1.609344);
  assert.equal(convert("lb-kg", 1), 0.45359237);
});

test("every main game type builds, and deduction puzzles have exactly one solution", () => {
  for (const t of ["macros", "deduction", "timeline", "mystery", "higherlower", "wildcard"] as const) {
    for (let i = 0; i < 10; i++) {
      const g = makeMainGame(t, `g-${t}-${i}`, null);
      assert.ok(g, t);
      assert.ok(g!.game.answer.length > 0);
      if (t === "deduction" && g!.check?.clues) assert.equal(countSolutions(g!.check.items, g!.check.clues), 1);
    }
  }
});

test("the game bag never repeats yesterday's type", () => {
  const f = new Freshness([{ plan_date: "2026-12-26", kind: "game", key: "macros", text: null }], "2026-12-27");
  assert.notEqual(pickGameType(f, "x")[0], "macros");
});

// ---------- layout, PDF, QR ----------

test("an issue is always four pages, the fold has the answers, and QR codes scan", async () => {
  const { inputs } = fixtureInputs({ planDate: "2026-12-27", ledger: [] });
  const issue = fitIssue(planIssue(inputs));
  const svgs = paperPages(issue);
  assert.equal(svgs.length, 4);
  assert.ok(issue.fold.some((f) => f.label === "Which word fits"));
  const url = issue.news.lead.qr?.url ?? "https://example.org/x";
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="612" height="792" viewBox="0 0 612 792"><rect width="612" height="792" fill="#fff"/>${qrSvg(url, 100, 100, 120)}</svg>`;
  const r = await renderGray(svg, 150);
  const rgba = new Uint8ClampedArray(r.width * r.height * 4);
  for (let i = 0; i < r.gray.length; i++) rgba.set([r.gray[i]!, r.gray[i]!, r.gray[i]!, 255], i * 4);
  assert.equal(jsQR(rgba, r.width, r.height)?.data, url);
  await assert.rejects(paperPdf(svgs.slice(0, 3), "x"), /exactly 4 pages/);
});

test("long stories lose a middle paragraph, never the ending", () => {
  assert.deepEqual(dropMiddle(["a", "b", "c", "d"]), ["a", "b", "d"]);
});

test("sparse sources still make a full issue (no goals sheet, no events, no quotes)", () => {
  const { inputs } = fixtureInputs({ planDate: "2026-12-28", ledger: [], sheetText: null });
  const sparse = fitIssue(planIssue({ ...inputs, events: [], quotes: [], signals: [], vocab: [], forecast: [] }));
  assert.equal(sparse.planner.goals.length, 3);
  assert.equal(paperPages(sparse).length, 4);
  assert.ok(sparse.discover.hunt.entries.length >= 10);
});

test("every reserve story names a source, and almost all can be followed by QR", () => {
  for (const s of RESERVE) {
    assert.ok(s.sources.length > 0, s.id);
    assert.ok(s.paragraphs.length >= 4, s.id);
  }
  assert.ok(RESERVE.filter((s) => s.qr?.url.startsWith("https://")).length >= RESERVE.length - 2);
  assert.equal(new Set(RESERVE.map((s) => s.id)).size, RESERVE.length);
});

// ---------- delivery & the 14-day run ----------

test("delivery: the ledger advances once even if the job runs twice", () => {
  const store = new PaperStore(new DatabaseSync(":memory:"));
  const { inputs } = fixtureInputs({ planDate: "2026-12-27", ledger: [] });
  const issue = fitIssue(planIssue(inputs));
  store.saveIssue(GUILD, READER, issue, false);
  store.recordDelivery(issue.issueId, "dm", "sent", "m1");
  store.recordDelivery(issue.issueId, "channel", "failed", null);
  assert.equal(store.commitDelivered(GUILD, READER, issue), true);
  assert.equal(store.commitDelivered(GUILD, READER, issue), false);
  const before = store.ledger(GUILD, READER, "2026-12-01", "2027-01-01").length;
  store.commitDelivered(GUILD, READER, issue);
  assert.equal(store.ledger(GUILD, READER, "2026-12-01", "2027-01-01").length, before);
  assert.deepEqual(store.deliveries(issue.issueId).map((d) => [d.destination, d.status]).sort(), [["channel", "failed"], ["dm", "sent"]]);
  // A preview never touches the ledger.
  const preview = fitIssue(planIssue(fixtureInputs({ planDate: "2026-12-28", ledger: [] }).inputs));
  store.saveIssue(GUILD, READER, preview, true);
  assert.equal(store.commitDelivered(GUILD, READER, preview), false);
});

test("a simulated fortnight passes every editorial check", () => {
  const { days } = simulateRun("2026-12-27", 14);
  const failed = checkRun(days).filter((c) => !c.pass);
  assert.deepEqual(failed, []);
});

// ---------- the bot-side service, with a fake server ----------


function service(fetchFn?: typeof fetch) {
  const store = freshStore();
  const svc = new PaperService({
    store,
    brain: null,
    config: { timezone: TZ, eveningHour: 21, place: "Thousand Oaks, California", lat: 34.17, lon: -118.84, eventFeeds: [], clubIdeas: true },
    botUserId: () => "bot",
    calendar: async () => [],
    worldNews: async () => [],
    fetchFn: fetchFn ?? ((async () => { throw new Error("offline"); }) as unknown as typeof fetch),
  });
  return { store, svc };
}

const channels = (o: { vocabVisible?: boolean } = {}): SourceChannel[] => [
  ch({ id: "v1", name: "vocab-words" }),
  ch({ id: "v2", name: "vocab-words", categoryName: "Old", recipientCanView: o.vocabVisible ?? false }),
  ch({ id: "q1", name: "quotes-to-quote" }),
];

test("service: reads only permitted channels, works offline with no keys, and delivers once", async () => {
  const { store, svc } = service();
  addMessage(store, "v1", "Laconic: using very few words\nserendipity: a happy accident", { at: at("2026-12-20T18:00:00Z") });
  addMessage(store, "v2", "Petrichor: the smell of rain", { at: at("2026-12-20T18:00:00Z") });
  addMessage(store, "q1", "Leave every kitchen cleaner than you found it, and every friend a little happier.", { at: at("2026-12-20T18:00:00Z") });
  const now = at("2026-12-27T05:00:00Z"); // Sat 9 pm
  const issue = await svc.issue("g", "u1", { kind: "evening" }, channels(), { now });
  assert.equal(issue.planDate, "2026-12-27");
  assert.equal(paperPages(issue).length, 4);
  const all = JSON.stringify(issue);
  assert.ok(/laconic/i.test(all), "saved word from a visible channel");
  assert.ok(!/petrichor/i.test(all), "nothing from a channel the reader can't see");
  assert.deepEqual(issue.planner.forecast, [], "offline: forecast left off, not invented");
  // Same trigger again (a restart): the snapshot is reused, and delivery commits once.
  const again = await svc.issue("g", "u1", { kind: "morning" }, channels(), { now: at("2026-12-27T15:00:00Z") });
  assert.equal(again.issueId, issue.issueId);
  assert.equal(svc.delivered("g", "u1", issue, [{ destination: "dm", status: "sent", messageId: "m" }]), true);
  assert.equal(svc.delivered("g", "u1", issue, [{ destination: "dm", status: "sent", messageId: "m2" }]), false);
  // A failed-only delivery never advances the ledger.
  const next = await svc.issue("g", "u1", { kind: "evening" }, channels(), { now: at("2026-12-28T05:00:00Z") });
  assert.equal(svc.delivered("g", "u1", next, [{ destination: "dm", status: "failed", messageId: null }]), false);
});

test("service: previews aren't stored; excluding a channel drops undelivered snapshots", async () => {
  const { store, svc } = service();
  addMessage(store, "v1", "Laconic: using very few words", { at: at("2026-12-20T18:00:00Z") });
  const now = at("2026-12-27T05:00:00Z");
  const p = await svc.issue("g", "u1", { kind: "evening" }, channels(), { now, preview: true });
  assert.equal(svc.paper.issue(p.issueId), null);
  const real = await svc.issue("g", "u1", { kind: "evening" }, channels(), { now });
  assert.ok(svc.paper.issue(real.issueId));
  svc.updateRoleMap("g", "u1", (m) => m.excluded.push("v1"));
  assert.equal(svc.paper.issue(real.issueId), null);
  const after = await svc.issue("g", "u1", { kind: "evening" }, channels(), { now });
  assert.ok(!/laconic/i.test(JSON.stringify(after.discover.hunt.entries)), "excluded channel no longer read");
});

test("service: the classic printout stays the default for everyone", () => {
  const { svc } = service();
  assert.equal(svc.edition("g", "someone"), "classic");
  svc.setEdition("g", "u1", "daily");
  assert.equal(svc.edition("g", "u1"), "daily");
  assert.equal(svc.edition("g", "someone"), "classic");
});
