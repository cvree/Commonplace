import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { Store } from "../src/db.js";
import { backupDatabase, backupPath } from "../src/backup.js";
import { explainStartupError, isDisallowedIntents } from "../src/startup.js";
import { addMessage } from "./helpers.js";

test("nightly backup makes a readable copy once a day and keeps only the newest", () => {
  const dir = mkdtempSync(join(tmpdir(), "dodo-backup-"));
  try {
    const store = new Store(join(dir, "dodo.db"));
    addMessage(store, "c1", "remember the retinol routine");
    const backups = join(dir, "backups");

    const made = backupDatabase(store.db, backups, "2026-12-01", 2);
    assert.equal(made, backupPath(backups, "2026-12-01"));
    assert.equal(backupDatabase(store.db, backups, "2026-12-01", 2), null, "same day: no second copy");

    const copy = new DatabaseSync(made!);
    const row = copy.prepare("SELECT content FROM messages").get() as { content: string };
    copy.close();
    assert.equal(row.content, "remember the retinol routine");

    writeFileSync(join(backups, "notes.txt"), "not a backup");
    backupDatabase(store.db, backups, "2026-12-02", 2);
    backupDatabase(store.db, backups, "2026-12-03", 2);
    assert.deepEqual(readdirSync(backups).sort(), ["dodo-2026-12-02.db", "dodo-2026-12-03.db", "notes.txt"]);
    store.db.close();
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("setup mistakes at startup get plain fixes", () => {
  assert.match(explainStartupError({ code: "TokenInvalid" })!, /Reset Token/);
  assert.match(explainStartupError({ code: "DisallowedIntents" })!, /Message Content Intent/);
  // Newer discord.js throws a plain Error with no code for this.
  assert.match(explainStartupError(new Error("Used disallowed intents"))!, /Message Content Intent/);
  assert.ok(isDisallowedIntents(new Error("Used disallowed intents")));
  assert.ok(isDisallowedIntents({ code: "DisallowedIntents" }));
  assert.ok(!isDisallowedIntents(new Error("Used invalid intents")));
  assert.match(explainStartupError({ code: "ENOTFOUND" })!, /reach Discord/);
  assert.equal(explainStartupError(new Error("something else")), null);
  assert.equal(explainStartupError(null), null);
});
