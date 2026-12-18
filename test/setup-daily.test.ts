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
    if (f.key === "birthdays") continue;
    const card = featureCard(f.key, "g", info);
    assert.ok(card, `${f.key} has a card`);
    const last = card!.components.at(-1)!.toJSON().components.at(-1)!;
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
