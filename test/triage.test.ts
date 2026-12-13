import { test } from "node:test";
import assert from "node:assert/strict";
import { planFor, triage, triagePrompt, type TriageItem } from "../src/triage.js";
import { FakeBrain } from "./helpers.js";

const base: TriageItem = {
  id: "1", kind: "note", collection: "quotes", title: "A good line", summary: "", tags: [], group: "",
  for_bot: false, remind_at: "", repeat: "", reminder_text: "", event_at: "", event_minutes: 60, metrics: [],
};

test("a quote gets filed with its collection's emoji", () => {
  const p = planFor(base);
  assert.equal(p.keep, true);
  assert.equal(p.react, "💬");
  assert.equal(p.reminder, null);
});

test("small talk is left alone", () => {
  const p = planFor({ ...base, kind: "chat", collection: "none" });
  assert.equal(p.keep, false);
  assert.equal(p.react, null);
});

test("a reminder with a future time is scheduled", () => {
  const now = Date.parse("2026-12-13T10:00:00-08:00");
  const p = planFor({ ...base, kind: "reminder", collection: "todo", remind_at: "2026-12-18T09:00:00-08:00", reminder_text: "Text Sam" }, now);
  assert.equal(p.react, "⏰");
  assert.equal(p.reminder?.text, "Text Sam");
  assert.equal(p.reminder?.at, Date.parse("2026-12-18T17:00:00Z"));
});

test("a reminder time in the past is ignored", () => {
  const now = Date.parse("2026-12-13T10:00:00-08:00");
  const p = planFor({ ...base, kind: "reminder", remind_at: "2026-12-01T09:00:00-08:00" }, now);
  assert.equal(p.reminder, null);
});

test("questions for the bot get answered, not filed", () => {
  const p = planFor({ ...base, kind: "question", for_bot: true });
  assert.equal(p.answer, true);
  assert.equal(p.react, null);
});

test("the prompt carries the time zone and channel names", () => {
  const prompt = triagePrompt([{ id: "9", channel: "gift-ideas", author: "Sam", content: "mug class for mom", attachments: [] }], "America/Los_Angeles", new Date("2026-12-13T18:00:00Z"));
  assert.match(prompt, /2026-12-13T10:00:00-08:00 \(Sunday\)/);
  assert.match(prompt, /#gift-ideas/);
});

test("triage cleans up messy AI output and drops unknown ids", async () => {
  const brain = new FakeBrain(() =>
    JSON.stringify({
      items: [
        { ...base, id: "1", collection: "made-up", tags: ["  Skin ", "", "A", "B", "C", "D"], repeat: "hourly" },
        { ...base, id: "999" },
      ],
    }),
  );
  const items = await triage(brain, [{ id: "1", channel: "inbox", author: "Sam", content: "x", attachments: [] }], "UTC");
  assert.equal(items.length, 1);
  assert.equal(items[0]!.collection, "other");
  assert.deepEqual(items[0]!.tags, ["skin", "a", "b", "c"]);
  assert.equal(items[0]!.repeat, "");
  assert.ok(brain.calls[0]!.json, "asked for structured JSON");
});
