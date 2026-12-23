import { test } from "node:test";
import assert from "node:assert/strict";
import { DEFAULT_LEADS, birthdayCard, birthdayReminder, featureCard, leadsLabel, parseLeads, trackerCard } from "../src/setup.js";
import { QUOTE_BANK, WORD_BANK, answerQuiz, checkGuess, cleanQuote, hint, pickQuote, pickWord, quizCard, wordsFromSaved, type QuizState } from "../src/daily.js";
import { FEATURES } from "../src/roles.js";

const info = { morning: "8:00 AM", evening: "9:00 PM", presenceOn: true };

test("birthday reminders default to the day before and the day of", () => {
  assert.deepEqual(DEFAULT_LEADS, [1, 0]);
  assert.deepEqual(parseLeads(null), [1, 0]);
  assert.deepEqual(parseLeads("[0,7,7,99]"), [7, 0]);
  assert.deepEqual(parseLeads("nope"), [1, 0]);
  assert.equal(leadsLabel([1, 0]), "1 day before and on the day");
  assert.equal(leadsLabel([0, 7, 1]), "1 week before, 1 day before and on the day");
  assert.match(birthdayReminder("Mom", "Mar 3", 1), /tomorrow/);
  assert.match(birthdayReminder("Mom", "Mar 3", 0), /Today/);
});

test("the birthday card has Add a person, and Remove only once there's someone", () => {
  const empty = birthdayCard("g", [], [1, 0]);
  const ids = (c: ReturnType<typeof birthdayCard>) => c.components.flatMap((r) => r.toJSON().components.map((x) => ("custom_id" in x ? x.custom_id : "")));
  assert.deepEqual(ids(empty), ["su:bd:add:g", "su:bd:when:g", "su:bd:done:g"]);
  const one = birthdayCard("g", [{ key: "mom", name: "Mom", month: 3, day: 3, inDays: 12 }], [1, 0]);
  assert.ok(ids(one).includes("su:bd:rm:g"));
  const text = JSON.stringify(one.embeds[0]!.toJSON());
  assert.match(text, /Mom/);
  assert.match(text, /in 12 days/);
  assert.match(text, /1 day before and on the day/);
});

test("every menu feature has a setup card that ends with Turn off", () => {
  for (const f of FEATURES) {
    if (f.key === "birthdays" || f.key === "forms" || f.key === "library") continue; // their own cards (library: saves.test.ts)
    const card = featureCard(f.key, "g", info);
    assert.ok(card, `${f.key} has a card`);
    const last = card!.components[0]!.toJSON().components.at(-1)!;
    assert.equal("custom_id" in last ? last.custom_id : "", `su:off:g:${f.key}`);
    assert.ok(card!.components[0]!.toJSON().components.length <= 5);
  }
  assert.equal(featureCard("nope", "g", info), null);
  assert.match(JSON.stringify(featureCard("games", "g", { ...info, presenceOn: false })!.embeds[0]!.toJSON()), /Presence Intent/);
});

test("the check-in card is an embed with when, where and how", () => {
  const e = trackerCard({ emoji: "⚖️", name: "Weight", question: "What's your weight?", at: "8:00 AM", example: "182.4 at 7:10am", late: true, channelId: "c1", color: 1 }).toJSON();
  assert.equal(e.title, "⚖️ Weight is on");
  assert.deepEqual(e.fields!.map((f) => f.name), ["⏰ When", "📍 Logged in", "✍️ How to answer"]);
  assert.match(e.description!, /start tomorrow/);
});

test("quizit checks answers kindly", () => {
  assert.equal(checkGuess("Laconic", "laconic"), "right");
  assert.equal(checkGuess(" laconic! ", "laconic"), "right");
  assert.equal(checkGuess("meticulus", "meticulous"), "close");
  assert.equal(checkGuess("procrastinating", "procrastinate"), "close");
  assert.equal(checkGuess("cat", "laconic"), "wrong");
  assert.equal(checkGuess("", "laconic"), "wrong");
  assert.equal(hint("laconic"), "L _ _ _ _ _ _  (7 letters)");
  const q: QuizState = { word: "laconic", definition: "Using very few words", day: "2026-12-18", tries: 0, hinted: false, done: "" };
  const wrong = answerQuiz(q, "brief");
  assert.equal(wrong.q.done, "");
  assert.equal(wrong.q.tries, 1);
  const right = answerQuiz(wrong.q, "laconic");
  assert.equal(right.q.done, "right");
  assert.equal(quizCard("g", right.q).components.length, 0);
  assert.equal(quizCard("g", q).components.length, 1);
});

test("quizit reads saved words and prefers yours, without repeats", () => {
  const mine = wordsFromSaved(["new word: laconic, using very few words", "Sanguine - optimistic when things look bad", "a random note about dinner", "petrichor (the smell of rain on dry ground)"]);
  assert.deepEqual(mine.map((w) => w.word), ["laconic", "Sanguine", "petrichor"]);
  assert.ok(mine.every((w) => w.mine));
  const picks = [0, 1, 3, 4].map((s) => pickWord(mine, [], s));
  assert.ok(picks.every((w) => w.mine));
  assert.equal(pickWord(mine, [], 2).mine, undefined);
  assert.notEqual(pickWord(mine, ["laconic", "sanguine"], 0).word, "laconic");
  assert.ok(WORD_BANK.length >= 50);
  assert.equal(new Set(WORD_BANK.map((w) => w.word)).size, WORD_BANK.length);
});

test("quotes: cleaned, not repeated, and a bank to start with", () => {
  assert.equal(cleanQuote('Quote: "Lost time is never found again."'), "Lost time is never found again.");
  const qs = [{ id: "a" }, { id: "b" }];
  assert.equal(pickQuote(qs, ["a"], 0)!.id, "b");
  assert.equal(pickQuote([], [], 0), null);
  assert.ok(QUOTE_BANK.every((q) => q.take.meaning && q.take.today && q.take.question));
});

import { isQuoteChannel, isVocabChannel, vocabFromPost } from "../src/daily.js";
import { FitbitClient, authUrl, checkinText, codeFrom, exchangeCode, fitLine, isSignedOut, refreshTokens, sleepFor, stepsByDay, weightFor } from "../src/fitbit.js";

test("Quizit reads #vocab-words posts: defined lines as-is, bare words to define", () => {
  assert.ok(isVocabChannel("vocab-words"));
  assert.ok(!isVocabChannel("quotes-to-quote"));
  assert.ok(isQuoteChannel("quotes-to-quote", null));
  assert.ok(isQuoteChannel("Advice: post is progress", "relationships"));
  assert.ok(!isQuoteChannel("gifts", "gifts"));
  const v = vocabFromPost("laconic: using very few words\n• Sanguine\n- per se\nwhat a day this has been honestly");
  assert.deepEqual(v.words.map((w) => w.word), ["laconic"]);
  assert.deepEqual(v.bare, ["sanguine", "per se"]);
});

test("Fitbit: sign-in link, pasted code, tokens", async () => {
  const cfg = { clientId: "cid", clientSecret: "sec" };
  const url = new URL(authUrl(cfg, "st8"));
  assert.equal(url.searchParams.get("redirect_uri"), "http://localhost");
  assert.equal(url.searchParams.get("access_type"), "offline");
  assert.match(url.searchParams.get("scope")!, /googlehealth\.sleep\.readonly/);
  assert.deepEqual(codeFrom("http://localhost/?state=st8&code=4/0AbcDEF-ghi&scope=x"), { code: "4/0AbcDEF-ghi", state: "st8" });
  assert.deepEqual(codeFrom("localhost/?code=4/0AbcDEFghijk"), { code: "4/0AbcDEFghijk", state: null });
  assert.equal(codeFrom("http://localhost/?error=access_denied"), null);
  const fake = async () => ({ ok: true, status: 200, json: async () => ({ access_token: "A", refresh_token: "R", expires_in: 3600 }), text: async () => "" });
  const tok = await exchangeCode(cfg, "c", fake, 0);
  assert.deepEqual(tok, { access: "A", refresh: "R", expires: 3_540_000 });
  assert.equal(await refreshTokens(cfg, tok, fake, 1000), tok, "not expired: no call");
  const noRefresh = async () => ({ ok: true, status: 200, json: async () => ({ access_token: "B", expires_in: 3600 }), text: async () => "" });
  assert.equal((await refreshTokens(cfg, tok, noRefresh, 4_000_000)).refresh, "R", "keeps the old refresh token");
});

test("Fitbit: steps, sleep and weight read from Google Health answers into check-in text", () => {
  assert.deepEqual(stepsByDay({ rollupDataPoints: [{ civilStartTime: "2026-12-18T00:00:00", steps: { countSum: "8430" } }, { civilStartTime: { date: { year: 2026, month: 12, day: 17 } }, steps: { countSum: 100 } }] }), { "2026-12-18": 8430, "2026-12-17": 100 });
  const sleep = { dataPoints: [{ sleep: { interval: { civilEndTime: "2026-12-18T06:45:00" }, summary: { minutesAsleep: "407" } } }, { sleep: { interval: { civilEndTime: "2026-12-18T15:00:00" }, summary: { minutesAsleep: "40" } } }] };
  assert.deepEqual(sleepFor(sleep, "2026-12-18"), { minutes: 407, wokeAt: "06:45" });
  assert.equal(sleepFor(sleep, "2026-12-17"), null);
  const weight = { dataPoints: [{ weight: { sampleTime: { civilTime: "2026-12-18T07:10:00" }, weightGrams: "82735" } }] };
  assert.deepEqual(weightFor(weight, "2026-12-18"), { lb: 182.4, at: "07:10" });
  const d = { day: "2026-12-18", steps: 8430, sleepMin: 407, wokeAt: "06:45", weightLb: 182.4, weighedAt: "07:10" };
  assert.equal(checkinText("weight", d), "182.4 at 7:10am");
  assert.equal(checkinText("sleep", d), "6.8, woke 6:45am");
  assert.equal(fitLine(d), "8,430 steps · 6.8 h sleep · 182.4 lb");
  assert.equal(checkinText("weight", { ...d, weightLb: null }), null);
});

test("Fitbit: one hourly read asks Google for steps, sleep and weight, and says why when nothing comes back", async () => {
  const cfg = { clientId: "cid", clientSecret: "sec" };
  const tok = { access: "A", refresh: "R", expires: Infinity };
  const seen: string[] = [];
  const answer = (body: unknown) => ({ ok: true, status: 200, json: async () => body, text: async () => "" });
  const ok = async (url: string) => {
    seen.push(decodeURIComponent(url.replace(/\+/g, " ")));
    if (url.includes("steps")) return answer({ rollupDataPoints: [{ civilStartTime: { date: { year: 2026, month: 12, day: 18 } }, steps: { countSum: "5000" } }] });
    if (url.includes("sleep")) return answer({ dataPoints: [{ sleep: { interval: { civilEndTime: { date: { year: 2026, month: 12, day: 18 }, time: { hours: 7, minutes: 5 } } }, summary: { minutesAsleep: "420" } } }] });
    return { ok: false, status: 403, json: async () => ({}), text: async () => "no weight scope" };
  };
  const warned: string[] = [];
  const d = await new FitbitClient(cfg, ok, (m) => warned.push(m)).day(tok, "2026-12-18", "2026-12-17", "2026-12-19");
  assert.deepEqual(d, { day: "2026-12-18", steps: 5000, sleepMin: 420, wokeAt: "07:05", weightLb: null, weighedAt: null });
  assert.ok(seen.some((u) => u.includes('weight.sample_time.physical_time >= "2026-12-17T00:00:00Z"')));
  assert.ok(seen.some((u) => u.includes('sleep.interval.civil_end_time >= "2026-12-17T12:00:00"')));
  assert.match(warned.join(), /weight: .*403/, "a failed data type is logged, not hidden");
  const down = async () => ({ ok: false, status: 500, json: async () => ({}), text: async () => "boom" });
  await assert.rejects(new FitbitClient(cfg, down, () => {}).day(tok, "2026-12-18", "2026-12-17", "2026-12-19"), /none of steps, sleep or weight/);
  const revoked = async () => ({ ok: false, status: 400, json: async () => ({}), text: async () => '{"error":"invalid_grant"}' });
  const err = await refreshTokens(cfg, { ...tok, expires: 0 }, revoked, 1).catch((e) => e);
  assert.ok(isSignedOut(err), "a dead sign-in is told apart from a network blip");
  assert.ok(!isSignedOut(await refreshTokens(cfg, { ...tok, expires: 0 }, down, 1).catch((e) => e)));
});

import { FORMS, defaultSub, formLinks, formsCard, inviteCard, isDue, reminderCard, whenLabel } from "../src/forms.js";

test("form reminders: weekly check-in Saturdays 10am, intimacy form on the 1st", () => {
  const weekly = FORMS.find((f) => f.id === "weekly")!;
  const monthly = FORMS.find((f) => f.id === "intimacy")!;
  assert.equal(whenLabel(weekly, defaultSub(weekly)), "Saturdays at 10am");
  assert.equal(whenLabel(monthly, defaultSub(monthly)), "the 1st of each month at 10am");
  // 2026-12-19 is a Saturday.
  assert.ok(isDue(weekly, defaultSub(weekly), { date: "2026-12-19", weekday: 6, hour: 10 }));
  assert.ok(!isDue(weekly, defaultSub(weekly), { date: "2026-12-19", weekday: 6, hour: 9 }));
  assert.ok(!isDue(weekly, { ...defaultSub(weekly), on: false }, { date: "2026-12-19", weekday: 6, hour: 10 }));
  assert.ok(isDue(monthly, defaultSub(monthly), { date: "2027-01-01", weekday: 5, hour: 10 }));
  assert.ok(isDue(monthly, { on: true, hour: 10, day: 28 }, { date: "2027-02-28", weekday: 0, hour: 10 }));
  assert.ok(isDue(monthly, { on: true, hour: 10, day: 30 }, { date: "2027-02-28", weekday: 0, hour: 10 }), "a 30th falls back to the month's last day");
});

test("form links are found in posts, and the cards are friendly with one-tap buttons", () => {
  assert.deepEqual(formLinks("here https://forms.gle/rjcznVyFohbL5GRM9 thanks"), ["https://forms.gle/rjcznVyFohbL5GRM9"]);
  assert.deepEqual(formLinks("<https://docs.google.com/forms/d/e/1FAIp/viewform?usp=sharing>"), ["https://docs.google.com/forms/d/e/1FAIp/viewform?usp=sharing"]);
  const r = reminderCard("g", FORMS[0]!, "https://forms.gle/x", 0);
  const btns = r.components[0]!.toJSON().components as { url?: string; custom_id?: string }[];
  assert.equal(btns[0]!.url, "https://forms.gle/x");
  assert.deepEqual(btns.slice(1).map((b) => b.custom_id), ["su:fm:done:g:weekly", "su:fm:later:g:weekly", "su:fm:skip:g:weekly"]);
  const card = formsCard("g", { weekly: defaultSub(FORMS[0]!) }, { weekly: "https://forms.gle/x" }, true);
  const text = JSON.stringify(card.embeds[0]!.toJSON());
  assert.match(text, /Saturdays at 10am/);
  assert.match(text, /couldn't find its link/, "the intimacy form has no link yet");
  assert.ok(JSON.stringify(card.components.map((c) => c.toJSON())).includes("su:fm:invite:g"));
  assert.ok(!JSON.stringify(formsCard("g", {}, {}, false).components.map((c) => c.toJSON())).includes("invite"), "only admins can invite");
  const inv = JSON.stringify(inviteCard("g", "cv", "Dodo HQ").embeds[0]!.toJSON());
  assert.match(inv, /won't ask again/);
});

test("printout card asks where it goes: DMs, its channel, or both", () => {
  const card = featureCard("printout", "g", { ...info, printWhere: "both", printChannel: "#daily-printout" })!;
  assert.equal(card.components.length, 2);
  const ids = card.components[1]!.toJSON().components.map((c) => ("custom_id" in c ? c.custom_id : ""));
  assert.deepEqual(ids, ["su:pr:where:g:dm", "su:pr:where:g:channel", "su:pr:where:g:both"]);
  assert.match(JSON.stringify(card.embeds[0]!.toJSON()), /Where should it go/);
});

import { isHumanMessage } from "../src/bot.js";

test("Dodo never treats its own button replies as something you wrote", () => {
  const bot = "111";
  assert.ok(isHumanMessage({ author: { bot: false, id: "u1" }, webhookId: null, applicationId: null }, bot));
  assert.ok(isHumanMessage({ author: { bot: true, id: "w1" }, webhookId: "w1", applicationId: null }, bot), "a shortcut webhook still counts");
  assert.ok(!isHumanMessage({ author: { bot: true, id: bot }, webhookId: bot, applicationId: bot, interactionMetadata: { id: "x" } }, bot), "a reply to a button tap");
  assert.ok(!isHumanMessage({ author: { bot: true, id: "w2" }, webhookId: "w2", applicationId: bot }, bot));
  assert.ok(!isHumanMessage({ author: { bot: true, id: "w3" }, webhookId: "w3", applicationId: null, interactionMetadata: {} }, null));
  assert.ok(!isHumanMessage({ author: { bot: true, id: "b2" }, webhookId: null, applicationId: null }, bot), "other bots");
});
