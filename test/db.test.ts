import { test } from "node:test";
import assert from "node:assert/strict";
import { addMessage, freshStore } from "./helpers.js";

test("saves messages and finds them by keyword (with word stems)", () => {
  const s = freshStore();
  const id = addMessage(s, "c-full", "Retinol at night made my skin calmer");
  const hits = s.search('"calm"*', ["c-full"]);
  assert.equal(hits.length, 1);
  assert.equal(hits[0]!.message_id, id);
});

test("search only looks in the channels it is given", () => {
  const s = freshStore();
  addMessage(s, "c-save", "private thought about retinol");
  assert.equal(s.search('"retinol"*', ["c-full"]).length, 0);
  assert.equal(s.search('"retinol"*', ["c-save"]).length, 1);
});

test("filing a message makes its title and tags searchable", () => {
  const s = freshStore();
  const id = addMessage(s, "c-full", "https://youtu.be/abc");
  s.saveEntry({ message_id: id, kind: "link", collection: "videos", title: "Five minute pasta", summary: "", tags: ["cooking"], group_key: null, created_at: Date.now() });
  assert.equal(s.search('"pasta"*', ["c-full"]).length, 1);
  assert.equal(s.search('"cooking"*', ["c-full"]).length, 1);
});

test("switching a channel off deletes what was saved from it", () => {
  const s = freshStore();
  s.upsertChannel("c-x", "g", "notes", "full");
  addMessage(s, "c-x", "something to forget");
  assert.equal(s.search('"forget"*', ["c-x"]).length, 1);
  s.setChannelMode("c-x", "off");
  assert.equal(s.search('"forget"*', ["c-x"]).length, 0);
  assert.equal(s.stats("g").messages, 0);
});

test("background filing never picks up save-only channels", () => {
  const s = freshStore();
  addMessage(s, "c-save", "diary entry");
  const fullId = addMessage(s, "c-full", "gift idea: candles for mom");
  const unfiled = s.unfiled(10).map((m) => m.id);
  assert.deepEqual(unfiled, [fullId]);
});

test("a malformed search query returns nothing instead of crashing", () => {
  const s = freshStore();
  addMessage(s, "c-full", "hello");
  assert.deepEqual(s.search('"unclosed', ["c-full"]), []);
});

test("reminders come due and repeat", () => {
  const s = freshStore();
  const id = s.addReminder({ guild_id: "g", user_id: "u1", channel_id: "c-full", text: "water plants", due_at: 1000, repeat: "daily", source_message_id: null });
  assert.equal(s.dueReminders(999).length, 0);
  assert.equal(s.dueReminders(1000)[0]!.id, id);
  s.rescheduleReminder(id, 5000);
  assert.equal(s.dueReminders(1000).length, 0);
});

test("editing and deleting keep the search index in step", () => {
  const s = freshStore();
  const id = addMessage(s, "c-full", "old words about lavender");
  s.updateMessageContent(id, "new words about rosemary");
  assert.equal(s.search('"lavender"*', ["c-full"]).length, 0);
  assert.equal(s.search('"rosemary"*', ["c-full"]).length, 1);
  s.deleteMessage(id);
  assert.equal(s.search('"rosemary"*', ["c-full"]).length, 0);
  assert.equal((s.db.prepare("SELECT count(*) AS n FROM search").get() as { n: number }).n, 0);
});

test("a big history import stays fast, so live commands aren't held up", () => {
  const s = freshStore();
  const save = (n: number) =>
    s.transaction(() => {
      for (let k = 0; k < n; k++) addMessage(s, "c-full", `history message ${k} about retinol and gifts`);
    });
  save(5000);
  const t = performance.now();
  save(100);
  // Used to scan the whole index for every message saved, so this grew with history size.
  assert.ok(performance.now() - t < 500, "saving 100 messages after 5,000 should take well under half a second");
});

test("a failed transaction rolls back everything in it", () => {
  const s = freshStore();
  assert.throws(() =>
    s.transaction(() => {
      addMessage(s, "c-full", "this should vanish");
      throw new Error("boom");
    }),
  );
  assert.equal(s.search('"vanish"*', ["c-full"]).length, 0);
});
