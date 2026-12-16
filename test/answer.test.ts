import { test } from "node:test";
import assert from "node:assert/strict";
import { answerQuestion, linkCitations, searchQuery, splitByAudience } from "../src/answer.js";
import { FakeBrain, addMessage, freshStore } from "./helpers.js";

test("questions become forgiving keyword searches", () => {
  assert.equal(searchQuery("What was that retinol routine I saved?"), '"retinol"* OR "routine"*');
  assert.equal(searchQuery("hey <@123> ok"), "");
});

test("citations become clickable jump links; made-up numbers are dropped", () => {
  const out = linkCitations("Use it at night [1]. Also [3].", ["https://discord.com/channels/g/c/1"]);
  assert.equal(out, "Use it at night [[1]](<https://discord.com/channels/g/c/1>). Also .");
});

test("audience split: private channels never go in a shared answer", () => {
  const asker = new Set(["shared", "mine"]);
  const audience = new Set(["shared"]); // the partner can't see "mine"
  const { shareable, hidden } = splitByAudience(asker, audience);
  assert.deepEqual([...shareable], ["shared"]);
  assert.deepEqual([...hidden], ["mine"]);
  // In a DM, everything the asker can see is fair game.
  assert.deepEqual([...splitByAudience(asker, null).shareable].sort(), ["mine", "shared"]);
});

test("save-only content is linked but never sent to the AI", async () => {
  const s = freshStore();
  addMessage(s, "c-full", "Retinol twice a week worked great");
  addMessage(s, "c-save", "Retinol made me cry, very personal diary entry");
  const brain = new FakeBrain(() => "Twice a week worked [1].");
  const result = await answerQuestion(brain, s, {
    guildId: "g",
    question: "how often retinol?",
    asker: "Sam",
    aiChannels: ["c-full"],
    saveOnlyChannels: ["c-save"],
    hiddenChannels: [],
    channelNames: new Map([["c-full", "inbox"], ["c-save", "journal"]]),
    reminders: [],
    timeZone: "America/Los_Angeles",
  });
  assert.ok(!brain.sentText().includes("diary"), "save-only text leaked to the AI");
  assert.match(result.text, /\[\[1 · [A-Z][a-z]{2} \d{1,2}\]\]\(<https:\/\/discord\.com\/channels\/g\/c-full\//);
  assert.match(result.text, /save-only/);
});

test("matches in channels the audience can't see go to the asker's DMs, not the answer", async () => {
  const s = freshStore();
  s.upsertChannel("c-priv", "g", "sam-skin", "full");
  addMessage(s, "c-priv", "retinol burned a bit");
  const brain = new FakeBrain(() => "Nothing in shared channels.");
  const result = await answerQuestion(brain, s, {
    guildId: "g",
    question: "retinol?",
    asker: "Sam",
    aiChannels: ["c-full"],
    saveOnlyChannels: [],
    hiddenChannels: ["c-priv"],
    channelNames: new Map(),
    reminders: [],
    timeZone: "America/Los_Angeles",
  });
  assert.equal(result.privateLinks.length, 1);
  assert.ok(!result.text.includes("burned"));
  assert.ok(!brain.sentText().includes("burned"));
});

test("no matches: a short honest reply without calling the AI", async () => {
  const s = freshStore();
  const brain = new FakeBrain(() => "should not be called");
  const result = await answerQuestion(brain, s, {
    guildId: "g", question: "pancakes?", asker: "Sam", aiChannels: ["c-full"], saveOnlyChannels: [], hiddenChannels: [],
    channelNames: new Map(), reminders: [], timeZone: "America/Los_Angeles",
  });
  assert.equal(brain.calls.length, 0);
  assert.match(result.text, /Nothing saved/);
});
